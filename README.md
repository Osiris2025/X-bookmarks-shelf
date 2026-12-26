# Bookmark Shelf

A private reading list for saved X posts. Search, filter by folder or tag, and use the Preview button to open a native-style preview card with the real avatar, post text, media, quoted post, and engagement.

## Daily data refresh

The app loads bookmarks at runtime from a single file:

```
public/data/bookmarks.json
```

To refresh:

1. Replace `public/data/bookmarks.json` with the new export. Keep the same shape: `themes`, `count`, and `bookmarks`.
2. Rebuild and republish.

No other data files need to change.

## Local development

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```
