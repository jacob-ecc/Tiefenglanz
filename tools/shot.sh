#!/bin/bash
# Screenshot im Handy-Format: tools/shot.sh name "query" [zeit-ms]
cd "$(dirname "$0")/.."
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=3 --window-size=${W:-390},${H:-844} --virtual-time-budget=${3:-3000} --autoplay-policy=no-user-gesture-required --allow-file-access-from-files --screenshot="$(pwd -W)/tools/shots/$1.png" "file:///C:/Users/Jacob/Sorting%20Game/tools/frame.html?w=${W:-390}&h=${H:-844}&$2" 2>&1 | grep -v "external_registry\|^$" | tail -1
