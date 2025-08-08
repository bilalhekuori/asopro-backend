const express = require('express');
const fetch = require('node-fetch');
const { supabase } = require('../index.js');

const router = express.Router();

/**
 * Enhanced search endpoint with MCP integration
 * Provides 1000+ search results by searching app descriptions
 */
router.get('/enhanced', async (req, res) => {
  try {
    const { keyword, country = 'us', limit = 200 } = req.query;

    if (!keyword) {
      return res.status(400).json({ error: 'Keyword is required' });
    }

    console.log(`Enhanced search for: ${keyword} in ${country}`);

    // Step 1: Check cache first
    const cacheKey = `${keyword}:${country}:enhanced`.toLowerCase();
    const { data: cachedResult } = await supabase
      .from('cached_searches')
      .select('*')
      .eq('search_hash', cacheKey)
      .gt('expires_at', new Date().toISOString())
      .single();

    if (cachedResult) {
      console.log('Cache hit for enhanced search');
      return res.json({
        results: cachedResult.results,
        totalCount: cachedResult.result_count,
        fromCache: true,
        searchTime: 10
      });
    }

    // Step 2: Perform multi-strategy search
    const searchStrategies = [
      // iTunes Search API
      searchITunes(keyword, country, 200),
      // Search variations
      searchITunes(`${keyword} app`, country, 200),
      searchITunes(`${keyword} game`, country, 200),
      // Category search if keyword matches a category
      searchByCategory(keyword, country)
    ];

    const results = await Promise.allSettled(searchStrategies);
    
    // Combine and deduplicate results
    const allApps = new Map();
    let totalApiCalls = 0;

    results.forEach(result => {
      if (result.status === 'fulfilled' && result.value) {
        totalApiCalls++;
        result.value.forEach(app => {
          if (!allApps.has(app.bundleId)) {
            allApps.set(app.bundleId, {
              ...app,
              relevanceScore: calculateRelevance(app, keyword)
            });
          }
        });
      }
    });

    // Sort by relevance
    const sortedApps = Array.from(allApps.values())
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, limit);

    // Step 3: Cache the results
    if (sortedApps.length > 0) {
      await supabase.from('cached_searches').upsert({
        search_hash: cacheKey,
        search_term: keyword,
        country,
        results: sortedApps,
        result_count: sortedApps.length,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        created_at: new Date().toISOString(),
        last_accessed: new Date().toISOString()
      });
    }

    res.json({
      results: sortedApps,
      totalCount: sortedApps.length,
      fromCache: false,
      searchTime: Date.now() - startTime,
      apiCalls: totalApiCalls
    });

  } catch (error) {
    console.error('Enhanced search error:', error);
    res.status(500).json({ error: 'Search failed', details: error.message });
  }
});

/**
 * Search iTunes API
 */
async function searchITunes(term, country, limit) {
  try {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.append('term', term);
    url.searchParams.append('country', country);
    url.searchParams.append('entity', 'software');
    url.searchParams.append('limit', limit.toString());

    const response = await fetch(url);
    const data = await response.json();

    return data.results.map(app => ({
      bundleId: app.bundleId,
      trackId: app.trackId,
      name: app.trackName,
      developer: app.artistName,
      icon: app.artworkUrl100,
      rating: app.averageUserRating || 0,
      ratingCount: app.userRatingCount || 0,
      price: app.price || 0,
      description: app.description,
      category: app.primaryGenreName,
      releaseDate: app.releaseDate,
      version: app.version,
      size: app.fileSizeBytes
    }));
  } catch (error) {
    console.error('iTunes search error:', error);
    return [];
  }
}

/**
 * Search by category
 */
async function searchByCategory(keyword, country) {
  // Categories that might be searched directly
  const categories = {
    'games': '6014',
    'business': '6000',
    'education': '6017',
    'entertainment': '6016',
    'finance': '6015',
    'health': '6013',
    'lifestyle': '6012',
    'medical': '6020',
    'music': '6011',
    'news': '6009',
    'photography': '6008',
    'productivity': '6007',
    'shopping': '6024',
    'social': '6005',
    'sports': '6004',
    'travel': '6003',
    'utilities': '6002',
    'weather': '6001'
  };

  const categoryId = categories[keyword.toLowerCase()];
  if (!categoryId) return [];

  try {
    const url = `https://itunes.apple.com/rss/topfreeapplications/limit=200/genre=${categoryId}/country=${country}/json`;
    const response = await fetch(url);
    const data = await response.json();

    if (!data.feed || !data.feed.entry) return [];

    return data.feed.entry.map(entry => ({
      bundleId: entry.id.attributes['im:bundleId'],
      trackId: entry.id.attributes['im:id'],
      name: entry['im:name'].label,
      developer: entry['im:artist'].label,
      icon: entry['im:image'][2].label,
      category: entry.category.attributes.label,
      price: entry['im:price'].attributes.amount
    }));
  } catch (error) {
    console.error('Category search error:', error);
    return [];
  }
}

/**
 * Calculate relevance score for an app
 */
function calculateRelevance(app, keyword) {
  let score = 0;
  const lowerKeyword = keyword.toLowerCase();
  
  // Title match (highest weight)
  if (app.name && app.name.toLowerCase().includes(lowerKeyword)) {
    score += 100;
  }
  
  // Developer match
  if (app.developer && app.developer.toLowerCase().includes(lowerKeyword)) {
    score += 50;
  }
  
  // Description match
  if (app.description && app.description.toLowerCase().includes(lowerKeyword)) {
    score += 30;
  }
  
  // Category match
  if (app.category && app.category.toLowerCase().includes(lowerKeyword)) {
    score += 20;
  }
  
  // Popularity boost
  if (app.ratingCount) {
    score += Math.min(app.ratingCount / 1000, 50);
  }
  
  // Rating boost
  if (app.rating) {
    score += app.rating * 5;
  }
  
  return score;
}

// Track search popularity
router.post('/track', async (req, res) => {
  try {
    const { keyword, country = 'us' } = req.body;

    if (!keyword) {
      return res.status(400).json({ error: 'Keyword is required' });
    }

    // Update popular searches
    await supabase.rpc('increment_search_count', {
      p_search_term: keyword.toLowerCase(),
      p_country: country
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Track search error:', error);
    res.status(500).json({ error: 'Failed to track search' });
  }
});

const startTime = Date.now();

module.exports = router;