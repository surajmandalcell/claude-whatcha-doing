#!/bin/zsh
# Make the README images from the raw window captures in docs/src/.
# Each image is only the band: from its status row down to the prompt box under it, cut out of the
# capture as a card with round corners and a soft shadow, on the wallpaper.
#   docs/src/threads-m.png -> docs/cover-m.png, docs/src/threads.png -> docs/cover-l.png,
#   docs/src/<name>.png -> docs/<name>.png for the rest.
# A capture is one iTerm window, 128 columns x 44 rows of 16 px, in demo mode (`/whatcha demo`)
# (`screencapture -o -l <window id> docs/src/<name>.png`). Run: zsh scripts/readme-images.zsh
set -e
cd "${0:A:h}/.."
wall=${WALLPAPER:-$HOME/Pictures/local_wallpapers_gradients/Fractal Maze - 20.jpg}
bg='#181818'   # the terminal background
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# The capture row where the cut starts: 10 px above the band's status row (terminal row r starts at 48 + 16 (r - 1)).
# shortcut: the crop rows are fixed per capture; re-measure them after a retake or a layout change.
typeset -A top=( threads-m 502 threads 390 summary 390 artifacts 502 settings 390 collapsed 630 minimized 630 )
typeset -A out=( threads-m cover-m threads cover-l )
bottom=720          # just under the prompt box's lower rule (y 712); the status line starts at 720
left=4 right=1042   # column 1 starts at x 14; x 1042 is tmux's edge line past column 128
pad=6               # terminal background added on the right, so both sides have 10 px
margin=32           # wallpaper around the card

for src in docs/src/*.png; do
  name=${src:t:r}
  [[ -n ${top[$name]} ]] || { echo "no crop row for $src" >&2; exit 1 }
  dst="docs/${out[$name]:-$name}.png"
  w=$((right - left + pad)) h=$((bottom - top[$name]))
  # The band, with round corners.
  magick "$src" -alpha off -crop "$((right - left))x${h}+${left}+${top[$name]}" +repage \
    -background "$bg" -gravity east -splice ${pad}x0 -gravity northwest -alpha set \
    \( -size ${w}x${h} xc:black -fill white -draw "roundrectangle 0,0 $((w-1)),$((h-1)) 12,12" -alpha off \) \
    -compose CopyOpacity -composite "$tmp/card.png"
  # Shadow: the card's outline, blurred, 55% black, 10 px lower.
  magick "$tmp/card.png" -channel RGB -evaluate set 0 +channel -bordercolor none -border $margin \
    -channel A -blur 0x14 -evaluate multiply 0.55 +channel "$tmp/sh.png"
  cw=$((w + 2 * margin)) ch=$((h + 2 * margin))
  # The same wallpaper width for every image, cut from the top, so the images look alike.
  magick "$wall" -resize "${cw}x${cw}^" -gravity north -extent "${cw}x${ch}" +gravity \
    "$tmp/sh.png" -geometry +0+10 -composite \
    "$tmp/card.png" -geometry +${margin}+${margin} -composite \
    -alpha set \( -size ${cw}x${ch} xc:black -fill white -draw "roundrectangle 0,0 $((cw-1)),$((ch-1)) 24,24" -alpha off \) \
    -compose CopyOpacity -composite -strip "$dst"
  echo "$dst"
done
