package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"backend/internal/db"
	"backend/internal/handlers"
	"backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

func setupRouter(h *handlers.Handler, jwtSecret string, allowedOrigins []string) *gin.Engine {
	router := gin.New()
	router.Use(gin.Recovery())
	var trusted []string
	if proxies := os.Getenv("TRUSTED_PROXIES"); proxies != "" {
		trusted = strings.Split(proxies, ",")
	}
	if err := router.SetTrustedProxies(trusted); err != nil {
		panic("invalid TRUSTED_PROXIES")
	}
	router.Use(func(c *gin.Context) {
		start := time.Now()
		c.Next()
		log.Printf("method=%s route=%s status=%d ms=%d", c.Request.Method, c.FullPath(), c.Writer.Status(), time.Since(start).Milliseconds())
	})
	router.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "private, no-store")
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		if origin := c.GetHeader("Origin"); origin != "" && c.Request.Method != "GET" && c.Request.Method != "OPTIONS" {
			allowed := false
			for _, o := range allowedOrigins {
				if origin == o {
					allowed = true
				}
			}
			if !allowed {
				c.AbortWithStatus(403)
				return
			}
		}
		c.Next()
	})
	router.GET("/readyz", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		pool, err := h.DB.DB()
		if err != nil || pool.PingContext(ctx) != nil {
			c.Status(503)
			return
		}
		c.Status(200)
	})

	// Apply CORS Middleware
	router.Use(middleware.CORSMiddleware(allowedOrigins))

	// Health check endpoints
	router.GET("/healthz", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status": "ok",
		})
	})

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":  "ok",
			"service": "BiteLens API",
		})
	})

	router.GET("/api/v1/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":  "ok",
			"service": "BiteLens API",
		})
	})

	// Public Auth routes
	authRoutes := router.Group("/api/v1/auth")
	{
		authRoutes.POST("/register", middleware.RateLimiterMiddleware(15, time.Minute), h.Register)
		authRoutes.POST("/login", middleware.RateLimiterMiddleware(15, time.Minute), h.Login)
		// Google sign-in disabled until audience and issuer verification are enforced.
		authRoutes.POST("/logout", middleware.AuthMiddleware(jwtSecret), h.Revoke)

		// Protected Auth routes
		protectedAuth := authRoutes.Group("/")
		protectedAuth.Use(middleware.AuthMiddleware(jwtSecret), h.Active)
		{
			protectedAuth.GET("/me", h.Me)
			protectedAuth.POST("/parental-consent", h.ParentalConsent)
		}
	}

	// API v1 routes
	apiRoutes := router.Group("/api/v1")
	{
		apiRoutes.GET("/additives/:code", h.GetAdditive)

		// Protected API routes
		protectedAPI := apiRoutes.Group("/")
		protectedAPI.Use(middleware.AuthMiddleware(jwtSecret), h.Active)
		{
			protectedAPI.POST("/scan", middleware.RateLimiterMiddleware(10, time.Minute), h.Scan)
			protectedAPI.GET("/history", h.GetHistory)
			protectedAPI.GET("/diary", h.Diary)
			protectedAPI.GET("/tracker", h.Tracker)
			protectedAPI.PUT("/tracker/:key", h.Tracker)
			protectedAPI.DELETE("/tracker/:key", h.Tracker)
			protectedAPI.POST("/photo", middleware.RateLimiterMiddleware(5, time.Minute), h.Photo)
			protectedAPI.PUT("/diary/:id", h.Diary)
			protectedAPI.DELETE("/diary/:id", h.Diary)
		}
	}

	return router
}

func main() {
	dsn := os.Getenv("DATABASE_URL")
	jwtSecret := os.Getenv("JWT_SECRET")
	if len(strings.TrimSpace(jwtSecret)) < 32 || jwtSecret == "default-bitelens-dev-secret-key-change-in-prod" {
		log.Fatal("Set JWT_SECRET to a random secret of at least 32 bytes")
	}
	if gin.Mode() == gin.ReleaseMode && (!strings.HasPrefix(dsn, "postgres://") && !strings.HasPrefix(dsn, "postgresql://") || os.Getenv("ALLOWED_ORIGINS") == "") {
		log.Fatal("Release requires PostgreSQL URL and ALLOWED_ORIGINS")
	}
	database, err := db.InitDB(dsn)
	if err != nil {
		log.Fatalf("Failed to initialize database: %v", err)
	}

	pool, err := database.DB()
	if err != nil {
		log.Fatal("database unavailable")
	}
	defer pool.Close()
	pool.SetMaxOpenConns(24)
	pool.SetMaxIdleConns(6)
	pool.SetConnMaxLifetime(30 * time.Minute)
	if os.Getenv("SKIP_MIGRATIONS") != "true" {
		if err := db.AutoMigrate(database); err != nil {
			log.Fatalf("Failed to auto-migrate database: %v", err)
		}

	}
	if os.Getenv("MIGRATE_ONLY") == "true" {
		return
	}
	originsEnv := os.Getenv("ALLOWED_ORIGINS")
	var allowedOrigins []string
	if originsEnv != "" {
		origins := strings.Split(originsEnv, ",")
		for _, o := range origins {
			if trimmed := strings.TrimSpace(o); trimmed != "" {
				allowedOrigins = append(allowedOrigins, trimmed)
			}
		}
	} else {
		allowedOrigins = []string{"http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:5173"}
	}

	h := handlers.NewHandler(database, jwtSecret)
	router := setupRouter(h, jwtSecret, allowedOrigins)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	server := &http.Server{
		Addr:    ":" + port,
		Handler: router, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}

	// Start server in background goroutine
	go func() {
		log.Printf("Starting BiteLens API server on port %s...\n", port)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("Server ListenAndServe error: %v\n", err)
		}
	}()

	// Graceful OS SIGTERM / SIGINT shutdown handler
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("Shutting down BiteLens API server gracefully...")

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := server.Shutdown(ctx); err != nil {
		log.Fatalf("Server forced shutdown: %v\n", err)
	}

	log.Println("Server shutdown complete.")
}
