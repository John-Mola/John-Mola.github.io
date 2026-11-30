# johnmola.com

Personal site of John M. Mola. Built with Jekyll and served by GitHub Pages from the `master` branch.
The previous Beautiful Jekyll site is preserved on the `old-site` branch.

## Where things live

| To change… | Edit |
| --- | --- |
| Bio (About card) and the line under your name | `index.md` |
| Science, Side Projects, Network lists | `_data/science.yml`, `_data/projects.yml`, `_data/network.yml` |
| Writing | add a file to `_posts/` named `YYYY-MM-DD-short-title.md` |
| Speaker page | `speaking/index.html` |
| Colors, fonts, layout | `assets/css/site.css` |
| Map, flight track, flowers and bee | `assets/js/map.js` |

A new post needs only this at the top, then Markdown below it:

```
---
title: "Your title"
tags: [bees, teaching]
---
```

Unfinished posts can sit in `_drafts/`; they aren't published until moved into `_posts/` with a date
in the filename. Everything from the old site (pages, PDFs, images) is on the `old-site` branch.

## Preview on your computer

```
bundle install
bundle exec jekyll serve
```

Then open http://localhost:4000.
