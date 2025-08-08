const fetch = require('node-fetch');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const { keyword, country = 'us', limit = 200 } = req.query;
  
  if (!keyword) {
    return res.status(400).json({ error: 'Keyword is required' });
  }

  try {
    // Call iTunes API
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.append('term', keyword);
    url.searchParams.append('country', country);
    url.searchParams.append('entity', 'software');
    url.searchParams.append('limit', limit.toString());

    const response = await fetch(url);
    const data = await response.json();

    const results = data.results.map(app => ({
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

    res.json({
      results,
      totalCount: results.length,
      fromCache: false,
      searchTime: 100
    });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
};