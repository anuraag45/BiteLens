package handlers

import (
	"backend/internal/models"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

func (h *Handler) Diary(c *gin.Context) {
	owner, ok := c.MustGet("userID").(uuid.UUID)
	if !ok || owner == uuid.Nil {
		c.AbortWithStatus(401)
		return
	}
	if c.GetHeader("X-Diary-Owner") != owner.String() {
		c.AbortWithStatus(409)
		return
	}
	db := h.DB.WithContext(c.Request.Context())
	if c.Request.Method == "GET" {
		day := c.Query("day")
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			c.AbortWithStatus(400)
			return
		}
		entries := []models.Meal{}
		q := db.Where("user_id = ?", owner).Order("created_at DESC")
		if c.Query("recent") == "1" {
			q = q.Limit(30)
		} else {
			q = q.Where("day = ?", day)
		}
		if q.Find(&entries).Error != nil {
			c.AbortWithStatus(500)
			return
		}
		c.JSON(200, entries)
		return
	}
	id, err := uuid.Parse(c.Param("id"))
	if err != nil || id == uuid.Nil {
		c.AbortWithStatus(400)
		return
	}
	if c.Request.Method == "DELETE" {
		result := db.Where("user_id = ? AND id = ?", owner, id).Delete(&models.Meal{})
		if result.Error != nil {
			c.AbortWithStatus(500)
			return
		}
		if result.RowsAffected == 0 {
			c.AbortWithStatus(404)
			return
		}
		c.Status(204)
		return
	}
	var entry models.Meal
	if c.ContentType() != "application/json" || c.ShouldBindJSON(&entry) != nil || strings.TrimSpace(entry.Name) == "" || *entry.Calories > 10*entry.BaseGrams {
		c.AbortWithStatus(400)
		return
	}
	for _, v := range []*float64{entry.Protein, entry.Carbs, entry.Fat} {
		if v != nil && *v > entry.BaseGrams {
			c.AbortWithStatus(400)
			return
		}
	}
	entry.ID = id
	entry.UserID = owner
	entry.Name = strings.TrimSpace(entry.Name)
	conflict := clause.OnConflict{Columns: []clause.Column{{Name: "user_id"}, {Name: "id"}}, DoUpdates: clause.AssignmentColumns([]string{"day", "slot", "name", "grams", "base_grams", "calories", "protein", "carbs", "fat"})}
	if db.Clauses(conflict).Create(&entry).Error != nil {
		c.AbortWithStatus(500)
		return
	}
	c.JSON(200, entry)
}
