package api

import (
	"encoding/json"
	"net/http"

	"github.com/cjber/material-ledger/backend/db"
	"github.com/cjber/material-ledger/backend/models"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
)

func SetupRouter() *chi.Mux {
	r := chi.NewRouter()

	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{"*"},
		AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
	}))

	r.Route("/api", func(r chi.Router) {
		r.Get("/artifacts", getArtifacts)
		r.Get("/materials", getMaterials)
	})

	return r
}

func getArtifacts(w http.ResponseWriter, r *http.Request) {
	rows, err := db.DB.Query("SELECT id, name, materials, xp FROM artifacts ORDER BY name ASC")
	if err != nil {
		http.Error(w, "Failed to fetch artifacts", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var artifacts []models.Artifact
	for rows.Next() {
		var a models.Artifact
		var matsJSON []byte
		if err := rows.Scan(&a.ID, &a.Name, &matsJSON, &a.Xp); err != nil {
			continue
		}
		if err := json.Unmarshal(matsJSON, &a.Materials); err != nil {
			continue
		}
		artifacts = append(artifacts, a)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(artifacts)
}

func getMaterials(w http.ResponseWriter, r *http.Request) {
	rows, err := db.DB.Query("SELECT name, locations FROM materials ORDER BY name ASC")
	if err != nil {
		http.Error(w, "Failed to fetch materials", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var materials []models.Material
	for rows.Next() {
		var m models.Material
		var locsJSON []byte
		if err := rows.Scan(&m.Name, &locsJSON); err != nil {
			continue
		}
		if len(locsJSON) > 0 {
			json.Unmarshal(locsJSON, &m.Locations)
		}
		materials = append(materials, m)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(materials)
}
