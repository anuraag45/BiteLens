package handlers

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPhotoReview(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"response": `{"foods":[{"name":"Poha","grams":125}]}`})
	}))
	defer server.Close()
	t.Setenv("VISION_URL", server.URL)
	t.Setenv("VISION_MODEL", "mock")
	router := gin.New()
	router.POST("/photo", (&Handler{}).Photo)
	for _, test := range []struct {
		data   string
		status int
	}{{"aGVsbG8=", 400}, {"/9j/AA==", 200}} {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest("POST", "/photo", strings.NewReader(`{"image":"`+test.data+`"}`)))
		if w.Code != test.status || test.status == 200 && !strings.Contains(w.Body.String(), "Poha") {
			t.Fatal(w.Code, w.Body)
		}
	}
}
