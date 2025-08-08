const express = require('express');
const fetch = require('node-fetch');
const { supabase } = require('../index.js');

const router = express.Router();

/**
 * Warm cache with popular searches
 */
router.post('/warm', async (req, res) => {
  try {
    const { country = 'us', limit = 10 } = req.body;

    console.log(`Starting cache warming for ${country}`);

    // Get popular searches
    const { data: popularSearches, error } = await supabase
      .from('popular_searches')
      .select('*')
      .eq('country', country)
      .order('search_count', { ascending: false })
      .limit(limit);

    if (error) {
      throw error;
    }

    if (!popularSearches || popularSearches.length === 0) {
      // Use default popular searches
      const defaultSearches = [
        'games', 'photo', 'video', 'music', 'social',
        'productivity', 'finance', 'health', 'education', 'shopping'
      ];

      for (const term of defaultSearches) {
        await warmSearch(term, country);
      }

      return res.json({
        success: true,
        warmed: defaultSearches.length,
        searches: defaultSearches
      });
    }

    // Warm cache for each popular search
    const warmedSearches = [];
    for (const search of popularSearches) {
      const success = await warmSearch(search.search_term, country);
      if (success) {
        warmedSearches.push(search.search_term);
      }
    }

    res.json({
      success: true,
      warmed: warmedSearches.length,
      searches: warmedSearches
    });

  } catch (error) {
    console.error('Cache warming error:', error);
    res.status(500).json({ error: 'Failed to warm cache' });
  }
});

/**
 * Warm a single search term
 */
async function warmSearch(term, country) {
  try {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.append('term', term);
    url.searchParams.append('country', country);
    url.searchParams.append('entity', 'software');
    url.searchParams.append('limit', '200');

    const response = await fetch(url);
    const data = await response.json();

    if (data.results && data.results.length > 0) {
      const apps = data.results.map(app => ({
        bundleId: app.bundleId,
        trackId: app.trackId,
        name: app.trackName,
        developer: app.artistName,
        icon: app.artworkUrl100,
        rating: app.averageUserRating || 0,
        ratingCount: app.userRatingCount || 0,
        price: app.price || 0,
        category: app.primaryGenreName
      }));

      // Cache the results
      const cacheKey = `${term}:${country}:enhanced`.toLowerCase();
      await supabase.from('cached_searches').upsert({
        search_hash: cacheKey,
        search_term: term,
        country,
        results: apps,
        result_count: apps.length,
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        created_at: new Date().toISOString(),
        last_accessed: new Date().toISOString()
      });

      console.log(`Warmed cache for: ${term} (${apps.length} results)`);
      return true;
    }

    return false;
  } catch (error) {
    console.error(`Failed to warm search for ${term}:`, error);
    return false;
  }
}

/**
 * Get cache statistics
 */
router.get('/stats', async (req, res) => {
  try {
    // Get cache counts
    const { count: searchCount } = await supabase
      .from('cached_searches')
      .select('*', { count: 'exact' });

    const { count: appCount } = await supabase
      .from('cached_apps')
      .select('*', { count: 'exact' });

    // Get today's stats
    const today = new Date().toISOString().split('T')[0];
    const { data: stats } = await supabase
      .from('cache_stats')
      .select('*')
      .eq('date', today);

    let totalHits = 0;
    let totalMisses = 0;
    let hitRate = 0;

    if (stats && stats.length > 0) {
      stats.forEach(stat => {
        totalHits += stat.hits || 0;
        totalMisses += stat.misses || 0;
      });

      if (totalHits + totalMisses > 0) {
        hitRate = (totalHits / (totalHits + totalMisses)) * 100;
      }
    }

    // Get popular searches
    const { data: popularSearches } = await supabase
      .from('popular_searches')
      .select('*')
      .order('search_count', { ascending: false })
      .limit(10);

    res.json({
      searches: searchCount || 0,
      apps: appCount || 0,
      hits: totalHits,
      misses: totalMisses,
      hitRate: hitRate.toFixed(1),
      popularSearches: popularSearches || []
    });

  } catch (error) {
    console.error('Cache stats error:', error);
    res.status(500).json({ error: 'Failed to get cache stats' });
  }
});

/**
 * Clear cache
 */
router.delete('/clear', async (req, res) => {
  try {
    const { type = 'all' } = req.query;

    if (type === 'all' || type === 'searches') {
      await supabase
        .from('cached_searches')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
    }

    if (type === 'all' || type === 'apps') {
      await supabase
        .from('cached_apps')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
    }

    res.json({ success: true, cleared: type });

  } catch (error) {
    console.error('Cache clear error:', error);
    res.status(500).json({ error: 'Failed to clear cache' });
  }
});

/**
 * Clean expired cache entries
 */
router.post('/clean', async (req, res) => {
  try {
    const now = new Date().toISOString();

    // Delete expired searches
    const { error: searchError } = await supabase
      .from('cached_searches')
      .delete()
      .lt('expires_at', now);

    if (searchError) throw searchError;

    // Delete expired apps
    const { error: appError } = await supabase
      .from('cached_apps')
      .delete()
      .lt('expires_at', now);

    if (appError) throw appError;

    res.json({ success: true, message: 'Expired cache entries cleaned' });

  } catch (error) {
    console.error('Cache clean error:', error);
    res.status(500).json({ error: 'Failed to clean cache' });
  }
});

module.exports = router;