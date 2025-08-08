#!/bin/bash

echo "🚀 ASO Pro Backend Deployment Script"
echo "====================================="
echo ""

# Check if Vercel CLI is installed
if ! command -v vercel &> /dev/null; then
    echo "📦 Installing Vercel CLI..."
    npm install -g vercel
else
    echo "✅ Vercel CLI is already installed"
fi

echo ""
echo "📝 Your Supabase credentials are already configured:"
echo "   URL: https://ovcthubdahxunqpgufgh.supabase.co"
echo ""

echo "🔄 Starting deployment to Vercel..."
echo ""
echo "When prompted:"
echo "1. Choose your account"
echo "2. Set project name to: asopro-backend"
echo "3. Use current directory (.)"
echo ""

# Deploy with Vercel
vercel

echo ""
echo "✅ Deployment complete!"
echo ""
echo "⚠️  IMPORTANT NEXT STEPS:"
echo "1. Go to https://vercel.com/dashboard"
echo "2. Click on your 'asopro-backend' project"
echo "3. Go to Settings → Environment Variables"
echo "4. Add these variables:"
echo ""
echo "   SUPABASE_URL = https://ovcthubdahxunqpgufgh.supabase.co"
echo "   SUPABASE_ANON_KEY = [your key from .env file]"
echo "   FRONTEND_URL = https://your-frontend.vercel.app"
echo "   NODE_ENV = production"
echo ""
echo "5. Redeploy after adding variables"
echo ""
echo "📱 Your backend will be available at the URL shown above!"