package models

type Artifact struct {
	ID        int            `json:"id,omitempty"`
	Name      string         `json:"name"`
	Materials map[string]int `json:"materials"`
	Xp        float64        `json:"xp"`
}

type Location struct {
	ExcavationSite string   `json:"excavationSite"`
	ExcavationURL  string   `json:"excavationUrl,omitempty"`
	DigSite        string   `json:"digSite,omitempty"`
	Requirements   []string `json:"requirements,omitempty"`
	Instances      int      `json:"instances"`
}

type Material struct {
	Name      string     `json:"name"`
	Locations []Location `json:"locations"`
}
