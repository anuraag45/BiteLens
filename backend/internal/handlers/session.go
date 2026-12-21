package handlers

import (
	"backend/internal/models"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm/clause"
	"time"
)

func (h *Handler) Active(c *gin.Context) {
	id := c.GetString("sessionID")
	if id == "" || c.GetTime("sessionExpiry").IsZero() {
		c.AbortWithStatus(401)
		return
	}
	var n int64
	if h.DB.WithContext(c.Request.Context()).Model(&models.Revocation{}).Where("id = ?", id).Count(&n).Error != nil {
		c.AbortWithStatus(503)
		return
	}
	if n > 0 {
		c.AbortWithStatus(401)
		return
	}
	c.Next()
}
func (h *Handler) Revoke(c *gin.Context) {
	entry := models.Revocation{ID: c.GetString("sessionID"), ExpiresAt: c.GetTime("sessionExpiry")}
	if h.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&entry).Error != nil {
		c.AbortWithStatus(503)
		return
	}
	h.DB.Where("expires_at < ?", time.Now()).Delete(&models.Revocation{})
	h.Logout(c)
}
