package models

import (
	"github.com/google/uuid"
	"time"
)

// Nutrient amounts refer to BaseGrams. Nil means unknown.
type Meal struct {
	User      *User     `gorm:"foreignKey:UserID;constraint:OnDelete:CASCADE" json:"-"`
	UserID    uuid.UUID `gorm:"type:uuid;primaryKey;index:diary_day" json:"-"`
	ID        uuid.UUID `gorm:"type:uuid;primaryKey" json:"id"`
	Day       string    `gorm:"size:10;index:diary_day" json:"day" binding:"required,datetime=2006-01-02"`
	Slot      string    `json:"slot" binding:"oneof=Breakfast Lunch Dinner Snack"`
	Name      string    `json:"name" binding:"required,max=120"`
	Grams     float64   `json:"grams" binding:"gte=0.1,lte=10000"`
	BaseGrams float64   `json:"baseGrams" binding:"gte=0.1,lte=10000"`
	Calories  *float64  `json:"calories" binding:"required,gte=0,lte=100000"`
	Protein   *float64  `json:"protein" binding:"omitempty,gte=0,lte=10000"`
	Carbs     *float64  `json:"carbs" binding:"omitempty,gte=0,lte=10000"`
	Fat       *float64  `json:"fat" binding:"omitempty,gte=0,lte=10000"`
	CreatedAt time.Time `json:"-"`
}
