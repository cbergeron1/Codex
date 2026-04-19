package db

import (
	"database/sql"
	"fmt"
	"log"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib"
)

var DB *sql.DB

func InitDB() error {
	host := os.Getenv("DB_HOST")
	port := os.Getenv("DB_PORT")
	user := os.Getenv("DB_USER")
	password := os.Getenv("DB_PASSWORD")
	dbname := os.Getenv("DB_NAME")

	if host == "" {
		host = "localhost"
	}
	if port == "" {
		port = "5432"
	}
	if user == "" {
		user = "postgres"
	}
	if password == "" {
		password = "postgres"
	}
	if dbname == "" {
		dbname = "material_ledger"
	}

	connStr := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, password, host, port, dbname)

	var err error
	DB, err = sql.Open("pgx", connStr)
	if err != nil {
		return fmt.Errorf("error opening db connection: %w", err)
	}

	err = DB.Ping()
	if err != nil {
		return fmt.Errorf("error pinging db: %w", err)
	}

	log.Println("Successfully connected to the database")

	return SetupSchema()
}

func SetupSchema() error {
	query := `
	CREATE TABLE IF NOT EXISTS artifacts (
		id SERIAL PRIMARY KEY,
		name VARCHAR(255) UNIQUE NOT NULL,
		materials JSONB NOT NULL,
		xp DOUBLE PRECISION DEFAULT 0
	);
	CREATE TABLE IF NOT EXISTS materials (
		name VARCHAR(255) PRIMARY KEY,
		locations JSONB
	);
	`
	_, err := DB.Exec(query)
	if err != nil {
		return fmt.Errorf("error setting up schema: %w", err)
	}

	// Migration for existing tables
	alterQuery := `ALTER TABLE artifacts ADD COLUMN IF NOT EXISTS xp DOUBLE PRECISION DEFAULT 0;`
	_, err = DB.Exec(alterQuery)
	if err != nil {
		return fmt.Errorf("error running migration: %w", err)
	}

	return nil
}
