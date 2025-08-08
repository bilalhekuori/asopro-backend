const express = require('express');
const fetch = require('node-fetch');
const { supabase } = require('../index.js');

const router = express.Router();

/**
 * Get all apps in a specific category
 */
router.get('/category', async (req, res) => {
  try {
    const { category, country = 'us', limit = 200, type = 'free' } = req.query;

    if (!category) {
      return res.status(400).json({ error: 'Category is required' });
    }

    // Category ID mapping
    const categoryIds = {
      'games': '6014',
      'business': '6000',
      'education': '6017',
      'entertainment': '6016',
      'finance': '6015',
      'health-fitness': '6013',
      'lifestyle': '6012',
      'medical': '6020',
      'music': '6011',
      'news': '6009',
      'photo-video': '6008',
      'productivity': '6007',
      'shopping': '6024',
      'social-networking': '6005',
      'sports': '6004',
      'travel': '6003',
      'utilities': '6002',
      'weather': '6001',
      'books': '6018',
      'food-drink': '6023',
      'magazines': '6021',
      'navigation': '6010',
      'reference': '6006'
    };

    const categoryId = categoryIds[category.toLowerCase()] || category;
    
    // Determine RSS feed URL based on type
    let feedType;
    switch(type) {
      case 'paid':
        feedType = 'toppaidapplications';
        break;
      case 'grossing':
        feedType = 'topgrossingapplications';
        break;
      default:
        feedType = 'topfreeapplications';
    }

    const url = `https://itunes.apple.com/rss/${feedType}/limit=${limit}/genre=${categoryId}/country=${country}/json`;
    
    console.log(`Fetching category apps from: ${url}`);
    
    const response = await fetch(url);
    const data = await response.json();

    if (!data.feed || !data.feed.entry) {
      return res.json({ apps: [], category, country, type });
    }

    const apps = data.feed.entry.map((entry, index) => ({
      rank: index + 1,
      bundleId: entry.id.attributes['im:bundleId'],
      trackId: entry.id.attributes['im:id'],
      name: entry['im:name'].label,
      developer: entry['im:artist'].label,
      icon: entry['im:image'][2].label,
      category: entry.category.attributes.label,
      price: parseFloat(entry['im:price'].attributes.amount),
      currency: entry['im:price'].attributes.currency,
      releaseDate: entry['im:releaseDate'].label,
      summary: entry.summary ? entry.summary.label : '',
      rights: entry.rights ? entry.rights.label : ''
    }));

    res.json({
      apps,
      category,
      country,
      type,
      totalCount: apps.length
    });

  } catch (error) {
    console.error('Category fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch category apps' });
  }
});

/**
 * Get enhanced app details
 */
router.get('/details/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { country = 'us' } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'App ID is required' });
    }

    // Check cache first
    const cacheKey = `app:${id}:${country}`;
    const { data: cachedApp } = await supabase
      .from('cached_apps')
      .select('*')
      .eq('bundle_id', id)
      .eq('country', country)
      .gt('expires_at', new Date().toISOString())
      .single();

    if (cachedApp) {
      console.log(`Cache hit for app: ${id}`);
      return res.json({
        app: cachedApp.data,
        fromCache: true
      });
    }

    // Fetch from iTunes API
    const url = `https://itunes.apple.com/lookup?id=${id}&country=${country}`;
    const response = await fetch(url);
    const data = await response.json();

    if (!data.results || data.results.length === 0) {
      return res.status(404).json({ error: 'App not found' });
    }

    const app = data.results[0];
    const appDetails = {
      bundleId: app.bundleId,
      trackId: app.trackId,
      name: app.trackName,
      developer: app.artistName,
      developerId: app.artistId,
      icon: app.artworkUrl512 || app.artworkUrl100,
      rating: app.averageUserRating || 0,
      ratingCount: app.userRatingCount || 0,
      currentVersionRating: app.averageUserRatingForCurrentVersion || 0,
      currentVersionRatingCount: app.userRatingCountForCurrentVersion || 0,
      price: app.price || 0,
      formattedPrice: app.formattedPrice,
      description: app.description,
      releaseNotes: app.releaseNotes,
      category: app.primaryGenreName,
      categoryId: app.primaryGenreId,
      genres: app.genres,
      genreIds: app.genreIds,
      releaseDate: app.releaseDate,
      currentVersionReleaseDate: app.currentVersionReleaseDate,
      version: app.version,
      size: app.fileSizeBytes,
      minimumOsVersion: app.minimumOsVersion,
      languageCodes: app.languageCodesISO2A,
      supportedDevices: app.supportedDevices,
      screenshots: app.screenshotUrls,
      ipadScreenshots: app.ipadScreenshotUrls,
      appStoreUrl: app.trackViewUrl,
      developerUrl: app.sellerUrl,
      supportUrl: app.supportUrl,
      features: app.features,
      advisories: app.advisories,
      isGameCenterEnabled: app.isGameCenterEnabled,
      hasInAppPurchases: app.hasInAppPurchases || false,
      contentRating: app.contentAdvisoryRating,
      contentDescriptions: app.contentDescriptions
    };

    // Cache the result
    await supabase.from('cached_apps').upsert({
      bundle_id: app.bundleId,
      track_id: app.trackId,
      country,
      data: appDetails,
      expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      created_at: new Date().toISOString(),
      last_accessed: new Date().toISOString()
    });

    res.json({
      app: appDetails,
      fromCache: false
    });

  } catch (error) {
    console.error('App details error:', error);
    res.status(500).json({ error: 'Failed to fetch app details' });
  }
});

/**
 * Get apps by developer
 */
router.get('/developer/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { country = 'us' } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'Developer ID is required' });
    }

    const url = `https://itunes.apple.com/lookup?id=${id}&entity=software&country=${country}`;
    const response = await fetch(url);
    const data = await response.json();

    if (!data.results || data.results.length === 0) {
      return res.status(404).json({ error: 'Developer not found' });
    }

    // First result is developer info, rest are apps
    const developer = data.results[0];
    const apps = data.results.slice(1).map(app => ({
      bundleId: app.bundleId,
      trackId: app.trackId,
      name: app.trackName,
      icon: app.artworkUrl100,
      rating: app.averageUserRating || 0,
      ratingCount: app.userRatingCount || 0,
      price: app.price || 0,
      category: app.primaryGenreName,
      releaseDate: app.releaseDate,
      version: app.version
    }));

    res.json({
      developer: {
        id: developer.artistId,
        name: developer.artistName,
        url: developer.artistLinkUrl
      },
      apps,
      totalCount: apps.length
    });

  } catch (error) {
    console.error('Developer apps error:', error);
    res.status(500).json({ error: 'Failed to fetch developer apps' });
  }
});

module.exports = router;