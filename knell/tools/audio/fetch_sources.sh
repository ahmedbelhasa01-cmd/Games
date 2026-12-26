#!/bin/bash
# The CC0 repositories the build reads (see sources.py for authors and what is used). Clones what is missing, at the commits this build was made from.
set -e; D="${KNELL_AUDIO_SRC:-/tmp/knell-audio-src}"; mkdir -p "$D"
get() { [ -d "$D/$1" ] || { git clone "https://github.com/$2" "$D/$1" && git -C "$D/$1" checkout -q "$3"; }; }
get VCSL sgossner/VCSL c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e
get SimonePiervergili-SoundEffects NeoSoundFonts/SimonePiervergili-SoundEffects 1041ecba5ee443202838c0cd6e909c3be44dc6db
get supercontinent dktr0/supercontinent 9c9d2c5392164d323a28c1d2730b04174f5e6f97
get karoryfer-bigcat.cello sfzinstruments/karoryfer-bigcat.cello 6fd75fbfc1dbb3109bf26220ba1adea46188a18b
get karoryfer.weresax sfzinstruments/karoryfer.weresax a4d756b21d2a573aca0d840cce7e71ba5effd4c6
get Karoryfer.HorsePulse sfzinstruments/Karoryfer.HorsePulse 6f4749d54512d762098ca726a3cbd13444562904
get kajahdus lehtoroni/kajahdus 9dae39425730eaa8d98bc04af191fbbda0e56d80
get sound-effects-library-weapons PanderMusubi/sound-effects-library-weapons e58b20e350765ebc3e0c54e80cf6b285fb28e470
# sgossner/VSCO-2-CE at 440300901dfe9275fd84e0b7763af1f8443ae62e, found through KNELL_VSCO
# luanti-org/minetest_game at 2617ea9081882955f16a98bb0298fab656e351eb, found through KNELL_LUANTI (its mods folder)
