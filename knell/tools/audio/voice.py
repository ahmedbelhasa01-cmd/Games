"""Narrator and Ormund: lines, accents (AquesTalk kana, corrected by hand), pauses and processing."""
import sys
from dsp import *
from sources import s
from bell import bell
import vv
N, O = 'narrator', 'ormund'
# id: who, style, speed, pitch, intonation, [pause s after each comma/stop], ja, en, kana
L = {
 'nar_1': (N, 53, .84, -.02, .95, [.34, .3], '夕べの鐘が鳴るかぎり、海は、この地へ帰らなかった。', 'So long as the evening bell was rung, the sea did not come home to this place.', "ユウベ'ノ/カネガ'/ナルカ'ギリ、ウ'ミワ、コノチ'エ/カエラ'ナカッタ"),
 'nar_2': (N, 53, .84, -.02, .95, [.3, .75, .16, .3], '死者ひとりに、鐘ひとつ。それが、海と交わした、古い約定であった。', 'One toll for each of the dead. Such was the old covenant, sworn with the sea.', "シ'シャ/_ヒト'リニ、カネ'/_ヒト'ツ、ソレガ'、ウ'ミト/カワ_シタ'、フル'イ/ヤクジョオデ'アッタ"),
 'nar_3': (N, 53, .84, -.03, .9, [.25, .8, .3], 'やがて鐘守は、弔いの手を止めた。死者を送らず、おのがもとに留めた。', 'In time the ringer stayed his hand from mourning. The dead he sent not on, but kept beside him.', "ヤガテ'/カネモリワ'、トムライノ'/テ'オ/トメタ'、シ'シャオ/オクラズ'、オ'ノガ/モト'ニ/トド'メタ"),
 'nar_4': (N, 53, .84, -.03, .95, [.25, .7, .32, .22], '名を、オルムント。鐘をこうべに戴き、いまも独り、潮の刻を数えている。', 'Ormund was he named. He bears the bell upon his head, and yet, alone, he counts the hours of the tide.', "ナオ'、オル'ムント、カネオ'/コオベニ'/イタダキ'、イ'マモ/_ヒト'リ、シオ'ノ/トキ'オ/カゾエ'テイル"),
 'nar_5': (N, 53, .86, -.02, .95, [.28, .3], 'されど、そなたの鐘は、ついに鳴らなかった。', 'Yet for thee, no bell was ever rung.', "サ'レド、ソ'ナタノ/カネワ'、ツ'イニ/ナラナ'カッタ"),
 'nar_6': (N, 53, .84, -.03, .9, [.12, .6, .2], 'ゆえに、死ねぬ。起きよ、鐘なき者。', 'And so thou canst not die. Rise, Unrung.', "ユエ'ニ、シネヌ'、オキ'ヨ、カネナ'キ/モノ'"),
 'or_intro_1': (O, 84, 1.0, -.06, .8, [.5, .14], '足音か。死者のものでは、ないな。', 'Footsteps. And not those of the dead.', "アシオ'トカ、シ'シャノ/モノ'デワ、ナ'イナ"),
 'or_intro_2': (O, 84, .95, -.06, .75, [.35], 'おまえの名を、鐘は知らぬ。', 'Thy name is not known to the bell.', "オマエノ'/ナオ'、カネワ'/シラヌ'"),
 'or_intro_3': (O, 82, 1.0, -.05, .9, [.12, .5], 'ならば今、鳴らしてやろう。その骨で。', 'Then I shall ring it for thee now. With thy bones.', "ナ'ラバ/イ'マ、ナラ_シテ'/ヤロオ'、ソノ'/ホネ'デ"),
 'or_phase2': (O, 81, 1.06, -.03, 1.15, [.12, .4, .3, .1], '割れよ、鐘。まだ足りぬ。まだ、誰も渡さぬ！', 'Break, then, bell! It is not enough. I will yield up none of them!', "ワレヨ'、カネ'、マ'ダ/タリヌ'、マ'ダ、ダレモ'/ワタサヌ'"),
 'or_death': (O, 84, .9, -.06, .9, [.5, .7, .35], 'ああ、鳴っている。みな、行くのか。', 'Ah. It is ringing. So you are leaving me, all of you.', "ア'ア、ナッテ'イル、ミナ'、イク'ノカ"),
 'or_kill_1': (O, 84, .95, -.06, .8, [.3], 'おまえも、ここに留まれ。', 'Stay thou here also.', "オマエモ'、ココニ'/トドマ'レ"),
 'or_kill_2': (O, 86, .95, -.05, .85, [.6], '鐘は鳴らさぬ。案ずるな。', 'No bell will be rung. Be not afraid.', "カネワ'/ナラサヌ'、アンズル'ナ"),
 'nar_end_1': (N, 53, .84, -.02, .95, [.8, .14, .85, .25], '鐘は鳴った。留められていた、すべての者のために。海は、静かに帰ってきた。', 'The bell was rung, for every soul that had been kept. And softly the sea came home.', "カネワ'/ナッタ'、トドメラレ'テイタ、ス'ベテノ/モノ'ノ/タメ'ニ、ウ'ミワ、シ'ズカニ/カ'エッテキタ"),
 'nar_end_2': (N, 53, .82, -.03, .9, [.2, 1.0], '終いのひと撞きは、そなたのものである。眠るがよい。', 'The last toll is thine. Now mayest thou sleep.', "シマイノ'/_ヒト'ツキワ、ソ'ナタノ/モノ'デアル、ネムルガ'/ヨ'イ"),
}
SLOT = dict(nar_1=7.4, nar_2=7.4, nar_3=7.4, nar_4=8.0, nar_5=4.7, nar_6=4.4, or_intro_1=4.1, or_intro_2=4.5, or_intro_3=5.4, nar_end_1=9.2, nar_end_2=9)
def raw(id):
    who, style, spd, pit, inton, pauses, ja, en, kana = L[id]
    def q():
        q = vv.query(ja, style); q['accent_phrases'] = vv.phrases(kana, style); q.update(speedScale=spd, pitchScale=pit, intonationScale=inton, prePhonemeLength=.03, postPhonemeLength=.15, outputSamplingRate=48000); i = 0
        for p in q['accent_phrases']:
            if p.get('pause_mora'): p['pause_mora']['vowel_length'] = pauses[i] * spd; i += 1
        assert i == len(pauses), (id, i, len(pauses)); return q, style
    import hashlib; return vv.take(id + '_' + hashlib.md5(repr(L[id][1:6] + L[id][8:]).encode()).hexdigest()[:6], q)
def comp(x, thr=-24, ratio=2.5, win=.02):
    e = np.sqrt(uniform_filter1d(mo(x) ** 2, S(win)) + 1e-10); g = np.minimum(0, (thr - 20 * np.log10(e)) * (1 - 1 / ratio)); return mul(x, db(uniform_filter1d(g, S(.03))))
def deess(x, f=5200, g=.5): h = hp(x, f, 2); e = np.sqrt(uniform_filter1d(h ** 2, S(.006)) + 1e-12); r = np.percentile(e, 88); return x - h * np.clip((e - r) / (e + 1e-9), 0, 1) * g
def hall(i, sec, t60, lo, hi): return norm(bp(decay(cut(s('ir_hall', i, mono=False) if i is not None else 0, 0, sec, 0, .3), t60), lo, hi))
def narrator(id):
    x = tight(raw(id), -40); x = deess(hp(x, 70)); x = speed(x, -.7); x = peq(peq(shelf(comp(norm(x, -6)), 7000, -2), 170, 2.5, .8), 2800, 1.5, 1); w = conv(np.concatenate([np.zeros(S(.022)), x]), hall(1, 1.6, 1.5, 160, 3200)); n = len(x) / SR + 1.1
    return fade(mix((norm(st(x)), 0, 0), (norm(w), 0, -19), n=n, stereo=True), .005, .5)
def ormund(id):
    x = tight(raw(id), -40); g = -4.2; x = deess(hp(x, 60)); v = speed(x, g); v = peq(peq(comp(norm(v, -6)), 130, 3, .8), 2400, 3, 1); sub = lp(rb(v, 1, -12, True), 240, 3); b0 = mo(bell(.55, 2.6, .9, 51, False)); br = conv(sat(v, 3), norm(decay(hp(b0, 110), 1.7))); h = conv(v, mo(hall(0, 2.8, 2.6, 110, 2600))); big = id in ('or_phase2', 'or_intro_3')
    th = morph_env(lp(np.tile(speed(s('didge_sus', 0), -4), 4), 700)[:len(v)], v) if len(v) else v
    return fade(mix((norm(v), 0, 0), (norm(sub), 0, -10), (norm(br), 0, -8 if big else -10), (norm(h), .03, -13), (norm(sat(v, 14)), 0, -14 if big else -20), (norm(th), 0, -17), n=len(v) / SR + 2.2), .004, 1.4)
def main(a):
    import build; m = build.man(); m['lines'] = {}; os.makedirs(build.OUT + '/voice', exist_ok=True); os.makedirs(build.PUB + '/voice', exist_ok=True)
    for id, l in L.items():
        x = narrator(id) if l[0] == N else ormund(id); lu = -18.0; y = x
        for _ in range(3): y = limit(y * db(lu - integ(y)), -2.0)
        e = uniform_filter1d(np.abs(mo(y)), S(.05)); talk = np.where(e > .02 * e.max())[0][-1] / SR; sf.write(f'{build.OUT}/voice/{id}.wav', y.astype('float32'), SR, subtype='FLOAT'); build.enc(f'{build.OUT}/voice/{id}.wav', f'{build.PUB}/voice/{id}.ogg', 96 if y.ndim == 2 else 80)
        m['lines'][id] = {'id': id, 'who': l[0], 'ja': l[6], 'en': l[7], 'dur': round(talk + .25, 2), 'f': f'voice/{id}.ogg'}; print(f"{id:11s} talk {talk:5.2f} slot {SLOT.get(id, 0):4.1f} file {len(y) / SR:5.2f} integ {integ(y):6.1f} tp {tp(y):5.1f}", 'OVER' if id in SLOT and talk > SLOT[id] else '')
    build.save(m)
