#!/bin/zsh
# Make the README images from the raw window captures in docs/src/.
#   docs/src/<name>.png -> docs/<name>.png  (window and shadow on transparent)
#   docs/src/threads-s.png -> docs/cover-s.png, docs/src/threads-m.png -> docs/cover-m.png,
#   docs/src/threads.png -> docs/cover-l.png (the band and the rows above it, on the wallpaper, 28 px corners)
# A capture is one terminal window: on a light background, or with alpha
# (`screencapture -o -l <window id> docs/src/<name>.png`). Run: zsh scripts/readme-images.zsh
set -e
cd "${0:A:h}/.."
wall=${WALLPAPER:-$HOME/Pictures/local_wallpapers_gradients/Fractal Maze - 20.jpg}
radius=10   # macOS window corner, in capture pixels
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# Cover sources: the capture name, the image it makes, and the capture row where the cut starts
# (20 px above the "✻ Cooked for Ns" line, so the line sits near the top like the reference cover).
# shortcut: the crop rows are fixed per capture; re-measure all three after a retake or a layout change.
typeset -A cover_name=( threads cover-l threads-m cover-m threads-s cover-s )
typeset -A cover_top=( threads 900 threads-m 1060 threads-s 1172 )
cover_bottom=44   # wallpaper under the window, in capture pixels

# Cut the window out of a capture: the box of the dark pixels, with round corners.
window() {
  # A capture with alpha (screencapture -o) already has the window's own round corners: keep them,
  # since flattening on white leaves a white fringe outside the real corner.
  # macOS draws a light gray outline on the corner pixels (alpha below 1); paint them the terminal
  # background (#181818), or they show as a white rim on the wallpaper.
  if [[ $(magick "$1" -format '%[opaque]' info:) == False ]]; then
    magick "$1" -trim +repage -channel RGB -fx 'a<1 ? 24/255 : u' +channel "$2"; return
  fi
  # The white border keeps -trim from eating dark rows that touch the edge, like a title bar.
  magick "$1" -background white -flatten -bordercolor white -border 1 "$tmp/base.png"
  local box=$(magick "$tmp/base.png" -colorspace gray -threshold 50% -format %@ info:)
  magick "$tmp/base.png" -crop "$box" +repage -write "$tmp/win.png" null:
  local w=$(magick identify -format %w "$tmp/win.png") h=$(magick identify -format %h "$tmp/win.png")
  magick "$tmp/win.png" -alpha set \
    \( -size ${w}x${h} xc:black -fill white -draw "roundrectangle 0,0 $((w-1)),$((h-1)) $radius,$radius" -alpha off \) \
    -compose CopyOpacity -composite "$2"
}

# Soft drop shadow under the window, on transparent.
shadow() {
  magick "$1" \( +clone -background black -shadow "$2" \) +swap -background none -layers merge +repage "$3"
}

# One wallpaper strip for all three covers, cropped from the top, so stacked covers show one continuous wallpaper.
# Width: the window plus 5% of it on each side. Height: the tallest cover.
window docs/src/threads.png "$tmp/w.png"
w=$(magick identify -format %w "$tmp/w.png") h=$(magick identify -format %h "$tmp/w.png")
cw=$((w * 110 / 100)) mx=$(( (w * 110 / 100 - w) / 2 ))
tallest=$((h - ${${(on)cover_top}[1]} + cover_bottom))
magick "$wall" -resize "${cw}x${tallest}^" -gravity north -extent "${cw}x${tallest}" "$tmp/wall.png"

# A cover: the window from row $2 down (top edge cut flat, bottom corners kept) on the wallpaper with a shadow.
make_cover() {
  local src=$1 top=$2 out=$3 ch
  window "$src" "$tmp/c.png"
  ch=$(( $(magick identify -format %h "$tmp/c.png") - top ))
  magick "$tmp/c.png" -crop "${w}x${ch}+0+${top}" +repage "$tmp/cut.png"
  # Shadow: the window's outline, blurred, 60% black, 14 px lower, drawn under the window.
  magick "$tmp/cut.png" -channel RGB -evaluate set 0 +channel -bordercolor none -border 120 \
    -channel A -blur 0x22 -evaluate multiply 0.6 +channel "$tmp/sh.png"
  local total=$((ch + cover_bottom))
  magick "$tmp/wall.png" -crop "${cw}x${total}+0+0" +repage \
    "$tmp/sh.png" -geometry +$((mx - 120))+$((14 - 120)) -composite \
    "$tmp/cut.png" -geometry +${mx}+0 -composite \
    -alpha set \( -size ${cw}x${total} xc:black -fill white -draw "roundrectangle 0,0 $((cw-1)),$((total-1)) 28,28" -alpha off \) \
    -compose CopyOpacity -composite -strip "$out"
  echo "$out"
}

for src in docs/src/*.png; do
  name=${src:t:r}
  [[ -n ${cover_name[$name]} ]] && make_cover "$src" ${cover_top[$name]} "docs/${cover_name[$name]}.png"
  # The full window with its own shadow, for the pages of the README; the threads captures only make covers.
  [[ $name == threads || $name == threads-m || $name == threads-s ]] && continue
  window "$src" "$tmp/w.png"
  shadow "$tmp/w.png" 45x16+0+10 "$tmp/ws.png"
  magick "$tmp/ws.png" -strip "docs/$name.png"
  echo "docs/$name.png"
done
