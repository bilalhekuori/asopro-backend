const express = require('express');
const fetch = require('node-fetch');

const router = express.Router();

/**
 * MCP Integration for advanced App Store data
 * This simulates MCP integration - in production, you would connect to actual MCP server
 */

/**
 * Deep search with description matching
 * Simulates app-store-scraper MCP capability
 */
router.get('/search/deep', async (req, res) => {
  try {
    const { keyword, country = 'us', limit = 1000 } = req.query;

    if (!keyword) {
      return res.status(400).json({ error: 'Keyword is required' });
    }

    console.log(`MCP deep search for: ${keyword}`);

    // In production, this would call the MCP server
    // For now, we'll use enhanced iTunes search with multiple strategies
    
    const searchPromises = [
      // Search main term
      searchWithDescription(keyword, country, 200),
      // Search with common app suffixes
      searchWithDescription(`${keyword} app`, country, 200),
      searchWithDescription(`${keyword} game`, country, 200),
      searchWithDescription(`${keyword} tool`, country, 200),
      searchWithDescription(`${keyword} pro`, country, 200),
      // Search related terms
      searchRelatedTerms(keyword, country, 200)
    ];

    const results = await Promise.allSettled(searchPromises);
    const allApps = new Map();

    results.forEach(result => {
      if (result.status === 'fulfilled' && result.value) {
        result.value.forEach(app => {
          if (!allApps.has(app.bundleId)) {
            allApps.set(app.bundleId, app);
          }
        });
      }
    });

    const uniqueApps = Array.from(allApps.values());
    
    // Score and sort by relevance
    const scoredApps = uniqueApps.map(app => ({
      ...app,
      relevanceScore: calculateDeepRelevance(app, keyword)
    }));

    const sortedApps = scoredApps
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, Math.min(limit, uniqueApps.length));

    res.json({
      results: sortedApps,
      totalCount: sortedApps.length,
      searchMethod: 'mcp_deep_search'
    });

  } catch (error) {
    console.error('MCP deep search error:', error);
    res.status(500).json({ error: 'Deep search failed' });
  }
});

/**
 * Get app keywords (simulated MCP feature)
 */
router.get('/apps/:id/keywords', async (req, res) => {
  try {
    const { id } = req.params;
    const { country = 'us' } = req.query;

    // In production, MCP would extract actual keywords from App Store
    // For now, we'll analyze the app and generate likely keywords
    
    const url = `https://itunes.apple.com/lookup?id=${id}&country=${country}`;
    const response = await fetch(url);
    const data = await response.json();

    if (!data.results || data.results.length === 0) {
      return res.status(404).json({ error: 'App not found' });
    }

    const app = data.results[0];
    const keywords = extractKeywords(app);

    res.json({
      appId: id,
      appName: app.trackName,
      keywords,
      totalKeywords: keywords.length
    });

  } catch (error) {
    console.error('MCP keywords error:', error);
    res.status(500).json({ error: 'Failed to extract keywords' });
  }
});

/**
 * Get competitor apps (simulated MCP feature)
 */
router.get('/apps/:id/competitors', async (req, res) => {
  try {
    const { id } = req.params;
    const { country = 'us', limit = 20 } = req.query;

    // First get the app details
    const appUrl = `https://itunes.apple.com/lookup?id=${id}&country=${country}`;
    const appResponse = await fetch(appUrl);
    const appData = await appResponse.json();

    if (!appData.results || appData.results.length === 0) {
      return res.status(404).json({ error: 'App not found' });
    }

    const app = appData.results[0];
    
    // Search for similar apps in the same category
    const searchUrl = new URL('https://itunes.apple.com/search');
    searchUrl.searchParams.append('term', app.primaryGenreName);
    searchUrl.searchParams.append('country', country);
    searchUrl.searchParams.append('entity', 'software');
    searchUrl.searchParams.append('limit', '200');
    searchUrl.searchParams.append('genreId', app.primaryGenreId);

    const searchResponse = await fetch(searchUrl);
    const searchData = await searchResponse.json();

    if (!searchData.results) {
      return res.json({ competitors: [] });
    }

    // Filter and score competitors
    const competitors = searchData.results
      .filter(comp => comp.bundleId !== app.bundleId)
      .map(comp => ({
        bundleId: comp.bundleId,
        trackId: comp.trackId,
        name: comp.trackName,
        developer: comp.artistName,
        icon: comp.artworkUrl100,
        rating: comp.averageUserRating || 0,
        ratingCount: comp.userRatingCount || 0,
        price: comp.price || 0,
        category: comp.primaryGenreName,
        similarityScore: calculateSimilarity(app, comp)
      }))
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, limit);

    res.json({
      app: {
        id: app.trackId,
        name: app.trackName,
        category: app.primaryGenreName
      },
      competitors,
      totalFound: competitors.length
    });

  } catch (error) {
    console.error('MCP competitors error:', error);
    res.status(500).json({ error: 'Failed to find competitors' });
  }
});

/**
 * Search with description matching (simulated)
 */
async function searchWithDescription(term, country, limit) {
  try {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.append('term', term);
    url.searchParams.append('country', country);
    url.searchParams.append('entity', 'software');
    url.searchParams.append('limit', limit.toString());

    const response = await fetch(url);
    const data = await response.json();

    if (!data.results) return [];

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
      hasInAppPurchases: app.hasInAppPurchases || false,
      size: app.fileSizeBytes,
      version: app.version
    }));
  } catch (error) {
    console.error('Search error:', error);
    return [];
  }
}

/**
 * Search related terms
 */
async function searchRelatedTerms(keyword, country, limit) {
  // Generate related search terms
  const relatedTerms = [
    keyword.split(' ')[0], // First word only
    keyword.replace(/s$/, ''), // Remove plural
    keyword + 's', // Add plural
  ];

  const results = [];
  for (const term of relatedTerms) {
    if (term && term !== keyword) {
      const apps = await searchWithDescription(term, country, Math.floor(limit / 3));
      results.push(...apps);
    }
  }

  return results;
}

/**
 * Calculate deep relevance score
 */
function calculateDeepRelevance(app, keyword) {
  let score = 0;
  const lowerKeyword = keyword.toLowerCase();
  const words = lowerKeyword.split(' ');

  // Title match (highest weight)
  if (app.name) {
    const lowerName = app.name.toLowerCase();
    if (lowerName === lowerKeyword) score += 200; // Exact match
    else if (lowerName.includes(lowerKeyword)) score += 100; // Contains full keyword
    else {
      // Check individual words
      words.forEach(word => {
        if (lowerName.includes(word)) score += 30;
      });
    }
  }

  // Description match (important for deep search)
  if (app.description) {
    const lowerDesc = app.description.toLowerCase();
    if (lowerDesc.includes(lowerKeyword)) score += 50;
    words.forEach(word => {
      const occurrences = (lowerDesc.match(new RegExp(word, 'g')) || []).length;
      score += Math.min(occurrences * 5, 25); // Cap at 25 points per word
    });
  }

  // Developer match
  if (app.developer && app.developer.toLowerCase().includes(lowerKeyword)) {
    score += 40;
  }

  // Category match
  if (app.category && app.category.toLowerCase().includes(lowerKeyword)) {
    score += 20;
  }

  // Popularity factors
  if (app.ratingCount) {
    score += Math.log10(app.ratingCount + 1) * 10;
  }
  if (app.rating) {
    score += app.rating * 8;
  }

  return score;
}

/**
 * Extract keywords from app data
 */
function extractKeywords(app) {
  const keywords = new Set();
  
  // Extract from title
  if (app.trackName) {
    const titleWords = app.trackName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(' ')
      .filter(word => word.length > 2);
    titleWords.forEach(word => keywords.add(word));
  }

  // Extract from category
  if (app.primaryGenreName) {
    keywords.add(app.primaryGenreName.toLowerCase());
  }

  // Extract common keywords from description
  if (app.description) {
    const commonAppKeywords = [
      'game', 'app', 'tool', 'editor', 'player', 'manager',
      'tracker', 'calculator', 'converter', 'scanner', 'reader',
      'viewer', 'browser', 'messenger', 'chat', 'social', 'photo',
      'video', 'music', 'audio', 'camera', 'filter', 'edit',
      'share', 'cloud', 'sync', 'backup', 'security', 'vpn',
      'fitness', 'health', 'workout', 'diet', 'meditation',
      'learning', 'education', 'language', 'math', 'science',
      'news', 'weather', 'travel', 'maps', 'navigation',
      'shopping', 'deals', 'discount', 'payment', 'wallet',
      'productivity', 'notes', 'calendar', 'reminder', 'task'
    ];

    const lowerDesc = app.description.toLowerCase();
    commonAppKeywords.forEach(keyword => {
      if (lowerDesc.includes(keyword)) {
        keywords.add(keyword);
      }
    });
  }

  return Array.from(keywords).slice(0, 30); // Return top 30 keywords
}

/**
 * Calculate similarity between two apps
 */
function calculateSimilarity(app1, app2) {
  let score = 0;

  // Same category
  if (app1.primaryGenreId === app2.primaryGenreId) {
    score += 50;
  }

  // Similar price range
  const priceDiff = Math.abs((app1.price || 0) - (app2.price || 0));
  if (priceDiff === 0) score += 30;
  else if (priceDiff < 1) score += 20;
  else if (priceDiff < 5) score += 10;

  // Similar rating
  const ratingDiff = Math.abs((app1.averageUserRating || 0) - (app2.averageUserRating || 0));
  if (ratingDiff < 0.5) score += 20;
  else if (ratingDiff < 1) score += 10;

  // Similar popularity (rating count)
  const count1 = app1.userRatingCount || 0;
  const count2 = app2.userRatingCount || 0;
  if (count1 > 0 && count2 > 0) {
    const ratio = Math.min(count1, count2) / Math.max(count1, count2);
    score += ratio * 20;
  }

  // Title similarity
  if (app1.trackName && app2.trackName) {
    const words1 = new Set(app1.trackName.toLowerCase().split(' '));
    const words2 = new Set(app2.trackName.toLowerCase().split(' '));
    const intersection = new Set([...words1].filter(x => words2.has(x)));
    if (intersection.size > 0) {
      score += intersection.size * 5;
    }
  }

  return score;
}

module.exports = router;