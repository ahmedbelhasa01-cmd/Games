"""Source table: every recording that goes into the build is named here, with its licence. To replace a sound with a better
recording, point its alias at another file (or add files to the list) and run build.sh again."""
import glob, os
from dsp import read
G = os.environ.get('KNELL_AUDIO_SRC', '/tmp/knell-audio-src')  # clones made by fetch_sources.sh
VS = os.environ.get('KNELL_VSCO', '/home/user/sgossner/vsco-2-ce'); LU = os.environ.get('KNELL_LUANTI', '/home/user/luanti-org/minetest_game/mods')
VC, SP, SC, KC, KT, KW, KH, KJ, PM = (f'{G}/{d}' for d in ('VCSL', 'SimonePiervergili-SoundEffects', 'supercontinent', 'karoryfer-bigcat.cello', 'karoryfer.war-tuba', 'karoryfer.weresax', 'Karoryfer.HorsePulse', 'kajahdus/konsa', 'sound-effects-library-weapons/samples'))
LIB = {  # root: (name, author, licence, url)
    VS: ('VSCO 2 Community Edition', 'Versilian Studios (Sam Gossner, Simon Dalzell / Ivy Audio, Elan Hickler)', 'CC0 1.0', 'https://github.com/sgossner/VSCO-2-CE'),
    VC: ('Versilian Community Sample Library', 'Versilian Studios and contributors', 'CC0 1.0', 'https://github.com/sgossner/VCSL'),
    LU: ('minetest_game: tnt, env_sounds', 'TumeniNodes, steveygos93, theneedle.tv, frankelmedico (tnt); Yuval (env_sounds)', 'CC0 1.0', 'https://github.com/luanti-org/minetest_game'),
    SP: ('Sound Effects', 'Simone Piervergili', 'CC0 1.0', 'https://github.com/NeoSoundFonts/SimonePiervergili-SoundEffects'),
    SC: ('supercontinent (etWater, etFieldfx, etDishes, etDrain)', 'the supercontinent ensemble', 'CC0 1.0', 'https://github.com/dktr0/supercontinent'),
    KC: ('Karoryfer x bigcat cello', 'Kamila Borowiak (cello), Karoryfer Lecolds, bigcat instruments', 'CC0 1.0', 'https://github.com/sfzinstruments/karoryfer-bigcat.cello'),
    KT: ('War Tuba', 'Jakub Lewicki (tuba), Karoryfer Lecolds', 'CC0 1.0', 'https://github.com/sfzinstruments/karoryfer.war-tuba'),
    KW: ('Weresax', 'Karoryfer Lecolds', 'CC0 1.0', 'https://github.com/sfzinstruments/karoryfer.weresax'),
    KH: ('Horse Pulse (bass tagelharpa)', 'Karoryfer Lecolds', 'CC0 1.0', 'https://github.com/sfzinstruments/Karoryfer.HorsePulse'),
    KJ: ('Kajahdus: Konsa impulse responses', 'lehtoroni', 'CC0 1.0', 'https://github.com/lehtoroni/kajahdus'),
    PM: ('Medieval Weapons Sound Library (sample)', 'Still North Media', 'CC0 1.0', 'https://github.com/PanderMusubi/sound-effects-library-weapons'),
}
P1, M1, M2, PC = f'{VS}/VSCO 1 Percussion', f'{VS}/Miscellania Raw/Misc 1', f'{VS}/Miscellania Raw/Misc 2', f'{VS}/Percussion'; I, ME = f'{VC}/Idiophones/Struck Idiophones', f'{VC}/Membranophones/Struck Membranophones'
SRC = {
    # bodies, drums, skins
    'bd_soft': f'{P1}/drums/bass/bdrum_muted_p*.wav', 'bd_mid': f'{P1}/drums/bass/bdrum_muted_m*.wav', 'bd_hard': f'{P1}/drums/bass/bdrum_muted_ff*.wav', 'bd_big': f'{ME}/Bass Drum 2/bassdrum_hit_f*.wav', 'bd_open': f'{ME}/Bass Drum 1/BDrumNew_hit_v[57]*.wav', 'bd_rub': f'{ME}/Bass Drum 2/bassdrum_rub*.wav', 'bd_cresc': f'{ME}/Bass Drum 2/bassdrum_cresc_*.wav', 'bd_roll': f'{ME}/Bass Drum 2/bassdrum_roll_m[fp].wav',
    'hand_soft': f'{P1}/drums/other/ethnic/giant/hand/*_pp*.wav', 'hand_mid': f'{P1}/drums/other/ethnic/giant/hand/*_[mp]*[1234].wav', 'hand_hard': f'{P1}/drums/other/ethnic/giant/hand/*_f*.wav', 'hand_brush': f'{P1}/drums/other/ethnic/giant/hand/*brush*.wav', 'mallet_big': f'{P1}/drums/other/ethnic/giant/mallet/*_f*.wav',
    'cajon': f'{I}/Cajon/*_mp_*.wav', 'cajon_hard': f'{I}/Cajon/*_f*.wav', 'tom_low': f'{ME}/Tom 2/Mallet/*v[34]*.wav', 'conga': f'{PC}/Conga-Hit*.wav', 'timp_low': f'{PC}/Timpani/Timpani1_Hit_v3*.wav', 'side': f'{P1}/drums/bass/bdrum_special_sidehit.wav',
    # wood, bone, crunch
    'knock': f'{KC}/Samples/noises/stuk*.wav', 'claves': f'{P1}/varWood/claves_m*.wav', 'woodclick': f'{P1}/varWood/wood_click*_p*.wav', 'woodclick_hard': f'{P1}/varWood/wood_click*f*.wav', 'slap': f'{P1}/varWood/slapstick[123].wav', 'slap_soft': f'{P1}/varWood/slapstick_quiet*.wav', 'slit': f'{P1}/varWood/log_drum/slitdrum0_mp*.wav', 'pedal': f'{VC}/Chordophones/Zithers/Upright Piano, Knight/Pedal/O*/*.wav',
    'crunch': f'{SP}/Misc/Crispy Crunch.wav', 'crunch4': f'{SP}/Misc/Chocolate Crunch.wav', 'knuckle': f'{SP}/Misc/Knuckle Crack.wav', 'snap': f'{SP}/Misc/Finger Snap 1.wav', 'ratchet': f'{PC}/Ratchet1-*.wav', 'guiro': f'{P1}/varWood/guiro_long*.wav',
    # friction, cloth, grit
    'clap': f'{I}/Claps/*.wav', 'handling': f'{KH}/Samples/fx/fx_handling.wav', 'slide_s': f'{KH}/Samples/fx/fx_slide_[12]_*.wav', 'slide_l': f'{KH}/Samples/fx/fx_slide_[34]_*.wav', 'strum': f'{KH}/Samples/fx/fx_strum_*.wav', 'body': f'{KH}/Samples/fx/fx_perc_*_p_*.wav', 'body_hard': f'{KH}/Samples/fx/fx_perc_*_f_*.wav', 'touch': f'{KH}/Samples/fx/fx_incidental_*.wav',
    'cabasa': f'{P1}/varMetal/various/cabasa_[1-6].wav', 'cabasa_roll': f'{P1}/varMetal/various/cabasa_roll*.wav', 'shaker': f"{P1}/varWood/Camo's Shaker/*.wav", 'maraca': f'{P1}/varWood/maraca[1-5].wav', 'maraca_shake': f'{P1}/varWood/maraca_shake.wav', 'brick': f'{M1}/brick_scrape*.wav', 'zip': f'{SP}/Misc/Jacket Zip.wav',
    # metal
    'sheet': f'{M1}/metal_hit[1-5].wav', 'sheet_low': f'{M1}/metal_hit[678].wav', 'sheet_hard': [f'{M1}/metal_hit9.wav', f'{M1}/metal_hit1[0134].wav'], 'chain': f'{M1}/chain_loop.wav', 'chain_grind': f'{M1}/chain_grind.wav', 'chain_long': f'{M1}/chaingrindLoop.wav',
    'anvil': f'{I}/Anvil/*_v3_*.wav', 'anvil_soft': f'{I}/Anvil/*_v2_*.wav', 'brake': f'{I}/Brake Drum/*Hammer*_v[23]*.wav', 'brake_soft': f'{I}/Brake Drum/*YarnM_v3*.wav', 'brake_susp': f'{I}/Brake Drum/*Susp_v[23]*.wav', 'brake_bow': f'{I}/Brake Drum/*Bowed*.wav', 'clash': f'{PM}/axe-norse-sword-blade-on-blade.ogg',
    'gong_smack': f'{P1}/varMetal/Gong/gong_smack_[12l]*.wav', 'gong_scrape': f'{P1}/varMetal/Gong/gong_scrape_*.wav', 'gong': f'{I}/Gong 1/gong_[mf]*.wav', 'gong_fff': f'{I}/Gong 1/gong_fff.wav', 'gong_f': f'{I}/Gong 1/gong_f.wav', 'gong_mf': f'{I}/Gong 1/gong_mf.wav', 'gong_p': f'{I}/Gong 1/gong_p.wav', 'gong_roll': f'{P1}/varMetal/Gong/gong_roll_long_f.wav',
    'chime_D3': f'{I}/Hand Chimes/sus_D3_*.wav', 'chime_D4': f'{I}/Hand Chimes/sus_D4_*.wav', 'chime_A4': f'{I}/Hand Chimes/sus_A4_*.wav', 'chime_D5': f'{I}/Hand Chimes/sus_D5_*.wav', 'chime_E3': f'{I}/Hand Chimes/sus_E3_*.wav', 'chime_E5': f'{I}/Hand Chimes/sus_E5_*.wav', 'tub_D3': f'{I}/Tubular Bells 1/chimes_D3_ff*.wav', 'tub_D3p': f'{I}/Tubular Bells 1/chimes_D3_pp*.wav', 'tub_C3': f'{I}/Tubular Bells 1/chimes_C3_f_*.wav', 'tub_D4': f'{I}/Tubular Bells 1/chimes_D4_ff*.wav',
    'tamb': f'{M2}/tamb3_[1-8].wav', 'tamb2': f'{M2}/tamb2_[1-4].wav', 'sleigh': f'{P1}/varMetal/various/sleighbell[12]_hit_*.wav', 'sleigh_shake': f'{P1}/varMetal/various/sleighbell2_shake1.wav', 'sleigh_shake1': f'{P1}/varMetal/various/sleighbell1_shake1.wav', 'nepal': f'{M2}/NepaleseBells/fx[123]_short_r0[1-9]_main.wav', 'nepal_long': f'{M2}/NepaleseBells/fx_long_1_main.wav', 'nepal_med': f'{M2}/NepaleseBells/fx_med_main.wav', 'triangle': f'{PC}/Triangle3-HitM_v2*.wav', 'agogo': f'{P1}/varMetal/various/agogoBell3_f*.wav', 'belltree': f'{P1}/varMetal/various/bell_tree_scrape*.wav', 'windchime': f'{P1}/varMetal/various/windchimes_random.wav', 'spoons': f'{M2}/spoons_fun.wav',
    'cym_bow': f'{PC}/susCymb1-bow-*.wav', 'cym_stick': f'{PC}/susCymb1-hitstick_[fm]*.wav', 'cym_scrape': f'{P1}/varMetal/Cymbals/susp/susp_FX_scrape_[123].wav', 'cym_scrape_l': f'{P1}/varMetal/Cymbals/susp/susp_FX_scrape_rapid.wav', 'cym_mallet': f'{P1}/varMetal/Cymbals/susp/susp_hit_softmall_f*.wav', 'cym_cresc': f'{PC}/susCymb1-cresc-*.wav', 'crash': f'{I}/Clash Cymbals 1/cymbal_crash1_[fm]*.wav', 'crash_short': f'{I}/Clash Cymbals 1/cymbal_crash1_short*.wav', 'vib_bow': f'{I}/Vibraphone/Bowed/*.wav', 'glass': f'{M1}/glass_break*.wav', 'dishes': f'{SC}/etDishes/*.wav',
    # air, water, fire, doors
    'whoosh': f'{SP}/Whoosh/Whoosh [2-8].wav', 'rain': f'{SP}/Nature/Rain_5.wav', 'rain_low': f'{SP}/Nature/Rain_[123].wav', 'wind': f'{SP}/Nature/Wind.wav', 'stream': f'{SP}/Nature/Stream.wav', 'sea': f'{SP}/Nature/Seashore.wav', 'thunder': f'{SP}/Nature/Thunder*.wav', 'ocean': f'{VC}/Membranophones/Other Membranophones/Ocean Drum/*.wav', 'blower': f'{VS}/Keys/Organ/Rode_Blower.wav', 'room': f'{M1}/ambience1.wav',
    'water': f'{LU}/env_sounds/sounds/env_sounds_water.*.ogg', 'lava': f'{LU}/env_sounds/sounds/env_sounds_lava.*.ogg', 'bubbles': f'{M1}/bubbles*.wav', 'drops': f'{SC}/etWater/00[1-7].wav', 'boom': f'{LU}/tnt/sounds/tnt_explode.ogg', 'burning': f'{LU}/tnt/sounds/tnt_gunpowder_burning.ogg', 'ignite': f'{LU}/tnt/sounds/tnt_ignite.ogg',
    'creak': f'{SP}/Door/Door Creak *.wav', 'door': f'{SP}/Door/*Door*S*.wav', 'steps': f'{SP}/Human/Sounds/Footstep *.wav', 'walking': f'{SP}/Human/Sounds/Walking.wav', 'nose': f'{SP}/Human/Sounds/Nose Breath.wav', 'exhale': f'{SP}/Human/Sounds/breathnoise exhale.wav', 'inhale': f'{SP}/Human/Sounds/breathnoise inhale.wav', 'gulp': f'{SP}/Human/Sounds/gulp.wav',
    # beasts
    'didge_bark': f'{VC}/Aerophones/Lip Aerophones/Didgeridoo/*Bark*.wav', 'didge_sus': f'{VC}/Aerophones/Lip Aerophones/Didgeridoo/*Sus*.wav', 'didge_phr': f'{VC}/Aerophones/Lip Aerophones/Didgeridoo/*Phrase*.wav', 'buzz': f'{VS}/Brass/OldTrombone/Buzz/*[FG]1*.wav', 'fall': f'{VS}/Brass/OldTrombone/Fall/*[AG]*1_1.wav', 'weresax': f'{KW}/Samples/alto/d[b]*2_f_*cnd.wav', 'cb_nv': f'{VS}/Strings/Solo Contrabass/SusNV/*_E0_v3*.wav', 'cb_trem': f'{VS}/Strings/Solo Contrabass/Trem/*_E0_v2*.wav', 'siren': f'{M1}/siren[1-5].wav',
    'ir_hall': f'{KJ}/KONSA_AULA_1.wav', 'ir_hall2': f'{KJ}/KONSA_AULA_2.wav', 'ir_stairs': f'{KJ}/KONSA_STAIRS_1.wav', 'ir_stairs3': f'{KJ}/KONSA_STAIRS_3.wav', 'ir_lobby': f'{KJ}/KONSA_HALL_1.wav', 'ir_small': f'{KJ}/KONSA_CAFE_1.wav',
}
used = set(); _f = {}
def files(a):
    if a not in _f: p = SRC[a]; _f[a] = sorted(sum((glob.glob(g) for g in ([p] if isinstance(p, str) else p)), [])); assert _f[a], f'source {a}: no file matches {p}'
    return _f[a]
def s(a, i=0, mono=True, trim=True): f = files(a); f = f[i % len(f)]; used.add(f); return read(f, mono, trim)
def count(a): return len(files(a))
