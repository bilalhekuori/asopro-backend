const express = require('express');
const cors = require('cors');

const app = express();

// Middleware
app.use(cors({
  origin: '*', // Allow all origins for now
  credentials: true
}));
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    timestamp: new Date().toISOString(),
    message: 'ASO Pro Backend is running!'
  });
});

// Basic search endpoint
app.get('/api/search/enhanced', async (req, res) => {
  const { keyword, country = 'us', limit = 200 } = req.query;
  
  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  try {
    // For now, return a simple response
    // In production, this would call iTunes API and do enhanced search
    res.json({
      results: [],
      totalCount: 0,
      fromCache: false,
      searchTime: 100,
      message: `Searching for "${keyword}" in ${country}`
    });
  } catch (error) {
    res.status(500).json({ error: 'Search failed' });
  }
});

// Cache stats endpoint
app.get('/api/cache/stats', (req, res) => {
  res.json({
    searches: 0,
    apps: 0,
    hits: 0,
    misses: 0,
    hitRate: '0.0',
    popularSearches: []
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ 
    error: 'Not found',
    path: req.path,
    method: req.method
  });
});

module.exports = app;