package cron

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
	"github.com/cjber/material-ledger/backend/db"
	"github.com/cjber/material-ledger/backend/models"
	"github.com/robfig/cron/v3"
)

func InitCron() *cron.Cron {
	c := cron.New()

	// Run every day at midnight (UTC)
	_, err := c.AddFunc("0 0 * * *", func() {
		log.Println("Running daily artifact fetch from Wiki...")
		fetchAndStoreArtifacts()
	})
	if err != nil {
		log.Fatalf("Failed to schedule cron job: %v", err)
	}

	c.Start()

	// Initial fetch on startup
	go func() {
		log.Println("Running initial artifact fetch from Wiki on startup...")
		fetchAndStoreArtifacts()
	}()

	return c
}

func fetchAndStoreArtifacts() {
	// API Endpoint for the 'damaged artefacts' wiki page raw text
	url := "https://runescape.wiki/api.php?action=query&prop=revisions&rvprop=content&titles=Artefacts&format=json"

	resp, err := http.Get(url)
	if err != nil {
		log.Printf("Error fetching wiki data: %v", err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		log.Printf("Wiki API returned status: %v", resp.Status)
		return
	}

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		log.Printf("Error reading wiki response body: %v", err)
		return
	}

	// Parse JSON
	var wikiResp map[string]interface{}
	if err := json.Unmarshal(body, &wikiResp); err != nil {
		log.Printf("Error unmarshalling wiki response: %v", err)
		return
	}

	content := extractWikiText(wikiResp)
	if content == "" {
		log.Println("Failed to extract wikitext from response")
		return
	}

	artifacts := parseWikiText(content)
	if len(artifacts) == 0 {
		log.Println("No artifacts parsed from wikitext")
		return
	}

	log.Printf("Parsed %d artifacts from Wiki. Storing in database...", len(artifacts))

	uniqueMaterials := make(map[string]bool)

	// Store in database
	for _, a := range artifacts {
		for matName := range a.Materials {
			uniqueMaterials[matName] = true
		}
		matsJSON, err := json.Marshal(a.Materials)
		if err != nil {
			log.Printf("Error marshalling materials for %s: %v", a.Name, err)
			continue
		}

		query := `
			INSERT INTO artifacts (name, materials, xp) 
			VALUES ($1, $2, $3)
			ON CONFLICT (name) DO UPDATE SET materials = EXCLUDED.materials, xp = EXCLUDED.xp;
		`
		_, err = db.DB.Exec(query, a.Name, matsJSON, a.Xp)
		if err != nil {
			log.Printf("Error upserting artifact %s: %v", a.Name, err)
		}
	}
	log.Println("Successfully saved artifacts to DB.")

	var matList []string
	for matName := range uniqueMaterials {
		matList = append(matList, matName)
	}
	go fetchAndStoreMaterials(matList)
}

func extractWikiText(wikiResp map[string]interface{}) string {
	query, ok := wikiResp["query"].(map[string]interface{})
	if !ok {
		return ""
	}
	pages, ok := query["pages"].(map[string]interface{})
	if !ok {
		return ""
	}

	for _, pageData := range pages {
		pData, ok := pageData.(map[string]interface{})
		if !ok {
			continue
		}
		revisions, ok := pData["revisions"].([]interface{})
		if !ok || len(revisions) == 0 {
			continue
		}
		rev, ok := revisions[0].(map[string]interface{})
		if !ok {
			continue
		}
		content, ok := rev["*"].(string)
		if ok {
			return content
		}
	}
	return ""
}

func parseWikiText(content string) []models.Artifact {
	nameRegex := regexp.MustCompile(`\|\s*\{\{[pP]linkt\|([^}]+)\}\}`)
	materialRegex := regexp.MustCompile(`^\*\s*(?:(\d+)\s*[×x]\s*)?\[\[([^\]|]+)(?:\|[^\]]+)?\]\]`)

	artifacts := make(map[string]models.Artifact)
	var currentName string
	var currentMaterials map[string]int
	var foundMatCost bool

	lines := strings.Split(content, "\n")

	for _, line := range lines {
		nameMatch := nameRegex.FindStringSubmatch(line)
		if len(nameMatch) > 1 {
			currentName = nameMatch[1]
			currentMaterials = make(map[string]int)
			continue
		}

		if currentName != "" {
			trimmedLine := strings.TrimSpace(line)
			if foundMatCost {
				xpStr := strings.TrimPrefix(trimmedLine, "|")
				xpStr = strings.TrimSpace(xpStr)
				xpStr = strings.ReplaceAll(xpStr, ",", "")
				xp, _ := strconv.ParseFloat(xpStr, 64)

				if len(currentMaterials) > 0 {
					artifacts[currentName] = models.Artifact{
						Name:      currentName,
						Materials: currentMaterials,
						Xp:        xp,
					}
				}
				currentName = ""
				foundMatCost = false
				continue
			}

			if strings.HasPrefix(trimmedLine, "*") {
				matMatch := materialRegex.FindStringSubmatch(trimmedLine)
				if len(matMatch) > 2 {
					qtyStr := matMatch[1]
					matName := matMatch[2]

					// Filter out the damaged artefact itself, or unstackable pieces like tetracompass pieces.
					if !strings.Contains(matName, "(damaged)") && !strings.Contains(matName, "piece") && !strings.Contains(matName, "piece)") {
						qty := 1
						if qtyStr != "" {
							qty, _ = strconv.Atoi(qtyStr)
						}
						currentMaterials[matName] = qty
					}
				}
			} else if strings.HasPrefix(trimmedLine, "| {{Coins") || strings.HasPrefix(trimmedLine, "|{{Coins") || strings.HasPrefix(trimmedLine, "| {{NA") {
				foundMatCost = true
			} else if strings.HasPrefix(trimmedLine, "|-") {
				currentName = "" // Reset if we hit a table row boundary without saving
				foundMatCost = false
			}
		}
	}

	var list []models.Artifact
	for _, a := range artifacts {
		list = append(list, a)
	}

	return list
}

func fetchAndStoreMaterials(materials []string) {
	log.Printf("Fetching locations for %d unique materials...", len(materials))
	for _, matName := range materials {
		time.Sleep(500 * time.Millisecond) // Be gentle on the Wiki API

		searchURL := "https://runescape.wiki/api.php?action=query&list=search&srsearch=" + url.QueryEscape("Material cache "+matName) + "&utf8=&format=json"
		resp, err := http.Get(searchURL)
		if err != nil {
			log.Printf("Error searching wiki for %s: %v", matName, err)
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()

		var searchResp struct {
			Query struct {
				Search []struct {
					Title string `json:"title"`
				} `json:"search"`
			} `json:"query"`
		}
		if err := json.Unmarshal(body, &searchResp); err != nil || len(searchResp.Query.Search) == 0 {
			continue
		}
		title := searchResp.Query.Search[0].Title

		extractURL := "https://runescape.wiki/api.php?action=parse&prop=text&page=" + url.QueryEscape(title) + "&format=json"
		respE, err := http.Get(extractURL)
		if err != nil {
			log.Printf("Error fetching html for %s: %v", title, err)
			continue
		}
		bodyE, _ := io.ReadAll(respE.Body)
		respE.Body.Close()

		var parseResp struct {
			Parse struct {
				Text struct {
					Content string `json:"*"`
				} `json:"text"`
			} `json:"parse"`
		}
		if err := json.Unmarshal(bodyE, &parseResp); err != nil {
			continue
		}

		htmlContent := parseResp.Parse.Text.Content
		doc, err := goquery.NewDocumentFromReader(strings.NewReader(htmlContent))
		if err != nil {
			log.Printf("Error parsing html for %s: %v", title, err)
			continue
		}

		var locations []models.Location

		// Find the true Locations header, and its following table
		doc.Find("h2#Locations").Each(func(i int, s *goquery.Selection) {
			table := s.Parent().NextAllFiltered("table.wikitable").First()

			table.Find("tbody tr").Each(func(j int, tr *goquery.Selection) {
				if j == 0 { // Skip header row
					return
				}

				loc := models.Location{}
				tds := tr.Find("td")

				if tds.Length() < 5 { // Expecting at least 5 cols based on wiki structure
					return
				}

				// Excavation site (col 0)
				tdExcavation := tds.Eq(0)
				loc.ExcavationSite = strings.TrimSpace(tdExcavation.Text())
				if a := tdExcavation.Find("a").First(); a.Length() > 0 {
					if href, exists := a.Attr("href"); exists {
						loc.ExcavationURL = "https://runescape.wiki" + href
					}
				}

				// Dig site (col 1)
				tdDigSite := tds.Eq(1)
				loc.DigSite = strings.TrimSpace(tdDigSite.Text())

				// Requirements (col 3)
				tdReqs := tds.Eq(3)
				tdReqs.Find("li").Each(func(k int, li *goquery.Selection) {
					// We drop the top-level plain Archaeology skill level requirement
					if img := li.Find("img[alt='Archaeology']"); img.Length() == 0 {
						// Clean absolute URLs for all nested anchor tags over the requirements
						li.Find("a").Each(func(l int, a *goquery.Selection) {
							if href, exists := a.Attr("href"); exists && strings.HasPrefix(href, "/") {
								a.SetAttr("href", "https://runescape.wiki"+href)
							}
						})

						// Clean absolute URLs for all nested images over the requirements
						li.Find("img").Each(func(l int, img *goquery.Selection) {
							// Example: `/images/Thumb/...` -> `https://runescape.wiki/images/Thumb/...`
							if src, exists := img.Attr("src"); exists && strings.HasPrefix(src, "/") {
								img.SetAttr("src", "https://runescape.wiki"+src)
							}
							if srcset, exists := img.Attr("srcset"); exists && strings.HasPrefix(srcset, "/") { // Replace first part of srcset at minimum
								img.SetAttr("srcset", "https://runescape.wiki"+srcset)
							}
						})

						html, err := li.Html()
						if err == nil {
							loc.Requirements = append(loc.Requirements, html)
						}
					}
				})

				// Instances (col 4)
				tdInstances := tds.Eq(4)
				loc.Instances, _ = strconv.Atoi(strings.TrimSpace(tdInstances.Text()))

				locations = append(locations, loc)
			})
		})

		if len(locations) > 0 {
			locBytes, _ := json.Marshal(locations)
			queryInsert := `
			INSERT INTO materials (name, locations) 
			VALUES ($1, $2)
			ON CONFLICT (name) DO UPDATE SET locations = EXCLUDED.locations;
			`
			_, err = db.DB.Exec(queryInsert, matName, locBytes)
			if err != nil {
				log.Printf("Error upserting material %s: %v", matName, err)
			}
		}
	}
	log.Println("Successfully saved material locations to DB.")
}
