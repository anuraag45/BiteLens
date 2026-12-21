package main

import (
	"backend/internal/auth"
	"backend/internal/db"
	"backend/internal/handlers"
	"backend/internal/models"
	"github.com/google/uuid"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestPrivateDiary(t *testing.T) {
	database, err := db.InitTestDB()
	if err != nil || db.AutoMigrate(database) != nil {
		t.Fatal("database setup failed")
	}
	secret := "local-test"
	router := setupRouter(handlers.NewHandler(database, secret), secret, nil)
	a, b := models.User{Email: "diary-a@example.org"}, models.User{Email: "diary-b@example.org"}
	for _, u := range []*models.User{&a, &b} {
		if err := database.Create(u).Error; err != nil {
			t.Fatal(err)
		}
	}
	path := "/api/v1/diary"
	item := path + "/" + uuid.NewString()
	list := path + "?day=2026-12-21"
	call := func(user models.User, method, url, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, url, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if user.ID != uuid.Nil {
			token, err := auth.GenerateJWT(user.ID, user.Email, secret, time.Hour)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("X-Diary-Owner", user.ID.String())
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s %s: got %d want %d", method, url, res.Code, status)
		}
		return res.Body.String()
	}
	data := `{"day":"2026-12-21","slot":"Lunch","name":"Rice","grams":50,"baseGrams":100,"calories":130}`
	call(models.User{}, "GET", list, "", 401)
	call(a, "PUT", item, strings.Replace(data, "50", "-1", 1), 400)
	call(a, "PUT", item, data, 200)
	call(a, "PUT", item, data, 200)
	call(b, "DELETE", item, "", 404)
	if call(b, "GET", list, "", 200) != "[]" || call(b, "GET", list+"&recent=1", "", 200) != "[]" {
		t.Fatal("cross-account read")
	}
	call(b, "PUT", item, strings.Replace(data, "Rice", "Soup", 1), 200)
	if strings.Count(call(a, "GET", list, "", 200), "Rice") != 1 {
		t.Fatal("retry duplicated or another owner overwrote entry")
	}
	call(a, "DELETE", item, "", 204)
	if !strings.Contains(call(b, "GET", list, "", 200), "Soup") {
		t.Fatal("cross-account delete")
	}
}
