package models

import (
	"github.com/google/uuid"
	"time"
)

// Key is "goals", a calendar date or a recipe UUID, scoped to the account.
type Tracker struct {
	User      *User     `gorm:"foreignKey:UserID;constraint:OnDelete:CASCADE" json:"-"`
	UserID    uuid.UUID `gorm:"type:uuid;primaryKey" json:"-"`
	Key       string    `gorm:"primaryKey;size:36" json:"key"`
	Data      string    `gorm:"type:text;not null" json:"data"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type Revocation struct {
	ID        string    `gorm:"primaryKey;size:36"`
	ExpiresAt time.Time `gorm:"index"`
}
