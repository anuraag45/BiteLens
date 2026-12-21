package handlers

import (
	"backend/internal/models"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm/clause"
	"math"
	"strings"
	"time"
)

type Ingredient struct {
	Name     string   `json:"name" binding:"required,max=120"`
	Grams    float64  `json:"grams" binding:"gt=0,lte=10000"`
	Calories float64  `json:"calories" binding:"gte=0,lte=1000"`
	Protein  *float64 `json:"protein" binding:"omitempty,gte=0,lte=100"`
	Carbs    *float64 `json:"carbs" binding:"omitempty,gte=0,lte=100"`
	Fat      *float64 `json:"fat" binding:"omitempty,gte=0,lte=100"`
}
type Recipe struct {
	Name  string       `json:"name" binding:"required,max=120"`
	Yield float64      `json:"yield" binding:"gt=0,lte=10000"`
	Parts []Ingredient `json:"parts" binding:"min=1,max=60,dive"`
}
type Goals struct {
	Calories int `json:"calories" binding:"gt=0,lte=20000"`
	Protein  int `json:"protein" binding:"gte=0,lte=1000"`
}
type Checkin struct {
	Weight *float64 `json:"weight" binding:"omitempty,gt=0,lte=1000"`
	Steps  *int     `json:"steps" binding:"omitempty,gte=0,lte=500000"`
	Water  int      `json:"water" binding:"gte=0,lte=30000"`
}

func (h *Handler) Tracker(c *gin.Context) {
	uid, ok := c.MustGet("userID").(uuid.UUID)
	if !ok || uid == uuid.Nil || c.GetHeader("X-Diary-Owner") != uid.String() {
		c.AbortWithStatus(409)
		return
	}
	db := h.DB.WithContext(c.Request.Context())
	key := c.Param("key")
	if c.Request.Method == "GET" {
		end, err := time.Parse(time.DateOnly, c.Query("end"))
		if err != nil {
			c.AbortWithStatus(400)
			return
		}
		start := end.AddDate(0, 0, -6).Format(time.DateOnly)
		var records []models.Tracker
		if db.Where("user_id = ? AND (key = ? OR length(key) = 36 OR key BETWEEN ? AND ?)", uid, "goals", start, c.Query("end")).Order("updated_at desc").Limit(500).Find(&records).Error != nil {
			c.AbortWithStatus(500)
			return
		}
		values := map[string]json.RawMessage{}
		for _, v := range records {
			values[v.Key] = json.RawMessage(v.Data)
		}
		var rows []struct {
			Day    string
			Energy float64
		}
		if db.Model(&models.Meal{}).Select("day, SUM(calories * grams / base_grams) AS energy").Where("user_id = ? AND day BETWEEN ? AND ?", uid, start, c.Query("end")).Group("day").Scan(&rows).Error != nil {
			c.AbortWithStatus(500)
			return
		}
		totals := map[string]int{}
		for _, r := range rows {
			totals[r.Day] = int(math.Round(r.Energy))
		}
		c.JSON(200, gin.H{"records": values, "energy": totals})
		return
	}
	var obj any
	if key == "goals" {
		obj = &Goals{}
	} else if _, err := time.Parse(time.DateOnly, key); err == nil {
		obj = &Checkin{}
	} else if _, err := uuid.Parse(key); err == nil && len(key) == 36 {
		obj = &Recipe{}
	} else {
		c.AbortWithStatus(400)
		return
	}
	if c.Request.Method == "DELETE" {
		if db.Where("user_id = ? AND key = ?", uid, key).Delete(&models.Tracker{}).Error != nil {
			c.AbortWithStatus(500)
			return
		}
		c.Status(204)
		return
	}
	if c.ContentType() != "application/json" || c.ShouldBindJSON(obj) != nil {
		c.AbortWithStatus(400)
		return
	}
	if r, ok := obj.(*Recipe); ok && strings.TrimSpace(r.Name) == "" {
		c.AbortWithStatus(400)
		return
	}
	data, _ := json.Marshal(obj)
	entry := models.Tracker{UserID: uid, Key: key, Data: string(data)}
	if db.Clauses(clause.OnConflict{UpdateAll: true}).Create(&entry).Error != nil {
		c.AbortWithStatus(500)
		return
	}
	c.JSON(200, obj)
}
