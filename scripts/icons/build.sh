#!/bin/sh
# Renders the app icons in public/ from the SVGs here. Needs ImageMagick 7.
# Run from the repository root after changing an SVG, and commit the PNGs.
set -eu
dir=scripts/icons
cp "$dir/icon.svg" public/icon.svg
magick -background none -density 384 "$dir/icon.svg" -resize 192x192 -depth 8 public/icon-192.png
magick -background none -density 384 "$dir/icon.svg" -resize 512x512 -depth 8 public/icon-512.png
magick -density 384 "$dir/icon-maskable.svg" -resize 512x512 -depth 8 public/icon-maskable-512.png
# iOS fills transparent corners with black and rounds the icon itself.
magick -density 384 "$dir/icon-maskable.svg" -resize 180x180 -depth 8 public/apple-touch-icon.png
