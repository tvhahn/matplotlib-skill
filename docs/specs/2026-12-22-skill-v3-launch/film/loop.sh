#!/bin/bash
# README loop from the finished frames: Mount Baker (3.2 s), then the names (3.5 s).
set -e; cd "$(dirname "$0")/.."
rm -rf work/loop; mkdir -p work/loop; n=0
for i in $(seq 0 95) $(seq 207 311); do
  ln -s "../frames/$(printf %05d $i).png" "work/loop/$(printf %05d $n).png"; n=$((n+1))
done
SC="scale=1200:675:flags=lanczos"
ffmpeg -y -loglevel error -framerate 30 -i work/loop/%05d.png -vf "$SC" \
  -c:v libwebp_anim -quality ${Q:-90} -compression_level 6 -loop 0 loop.webp
ffmpeg -y -loglevel error -framerate 30 -i work/loop/%05d.png -vf \
  "fps=15,$SC,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" \
  -loop 0 loop.gif
ls -l loop.webp loop.gif
