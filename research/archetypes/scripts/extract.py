"""Per game, per player event counts, ice time by situation and on-ice 5v5 numbers from raw play-by-play + shift charts."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from paths import WORK, REPO
import gzip, json, math, sys, os
import numpy as np, pandas as pd

R = str(WORK / 'raw')
ATT = ('shot-on-goal', 'missed-shot', 'blocked-shot', 'goal')

def sec(period, clock):
    m, s = clock.split(':'); return (period - 1) * 1200 + int(m) * 60 + int(s)

def parse_t(s):
    m, x = s.split(':'); return int(m) * 60 + int(x)

def game_rows(gid, xg=None):
    pbp = json.load(gzip.open(f'{R}/pbp/{gid}.json.gz', 'rt'))
    sh = json.load(gzip.open(f'{R}/sh/{gid}.json.gz', 'rt'))['data']
    home, away = pbp['homeTeam']['id'], pbp['awayTeam']['id']
    ros = {r['playerId']: (r['teamId'], r['positionCode']) for r in pbp['rosterSpots']}
    pl = [p for p in pbp['plays'] if p['periodDescriptor'].get('periodType') != 'SO']
    shifts = [r for r in sh if r.get('typeCode') == 517 and r.get('startTime') and r.get('endTime') and r['playerId'] in ros]
    if not shifts or not pl: return None
    T = max(3600, max((r['period'] - 1) * 1200 + parse_t(r['endTime']) for r in shifts)) + 1
    pids = sorted({r['playerId'] for r in shifts})
    ix = {p: i for i, p in enumerate(pids)}
    on = np.zeros((len(pids), T + 1), bool)
    for r in shifts:
        o = (r['period'] - 1) * 1200
        a, b = o + parse_t(r['startTime']), o + parse_t(r['endTime'])
        if b > a: on[ix[r['playerId']], a:b] = True
    team = np.array([ros[p][0] for p in pids]); pos = np.array([ros[p][1] for p in pids])
    isg = pos == 'G'
    cnt = {}
    for tm in (home, away):
        cnt[tm] = (on[(team == tm) & ~isg].sum(0), on[(team == tm) & isg].sum(0) > 0)
    both_g = cnt[home][1] & cnt[away][1]
    toi = {}
    out = {p: dict(game_id=gid, player_id=p, team=ros[p][0], pos=ros[p][1]) for p in pids}
    for p in pids:
        tm = ros[p][0]; opp = away if tm == home else home
        o = on[ix[p]]; own, ops = cnt[tm][0], cnt[opp][0]
        r = out[p]
        r['toi'] = o.sum() / 60
        r['toi_5v5'] = (o & both_g & (own == 5) & (ops == 5)).sum() / 60
        r['toi_pp'] = (o & both_g & (own > ops) & (own <= 5)).sum() / 60
        r['toi_pk'] = (o & both_g & (own < ops) & (ops <= 5)).sum() / 60
        r['toi_oth'] = (o & both_g & (own == ops) & (own < 5) ).sum() / 60
    def onice(t, strict_after=True):
        """boolean vector over pids on ice for an event at second t (start < t <= end)"""
        return on[:, max(t - 1, 0)]
    def add(p, k, v=1):
        if p in out: out[p][k] = out[p].get(k, 0) + v
    for p in pl:
        k = p['typeDescKey']; d = p.get('details') or {}
        t = sec(p['periodDescriptor']['number'], p['timeInPeriod'])
        ow = d.get('eventOwnerTeamId'); sc = p.get('situationCode', '')
        ev5 = (sc == '1551')
        if k == 'hit':
            add(d.get('hittingPlayerId'), 'hits'); add(d.get('hitteePlayerId'), 'hits_taken')
            if ev5: add(d.get('hittingPlayerId'), 'hits5'); add(d.get('hitteePlayerId'), 'hits_taken5')
        elif k == 'giveaway':
            add(d.get('playerId'), 'give'); (ev5 and add(d.get('playerId'), 'give5')); z = d.get('zoneCode'); add(d.get('playerId'), 'give_d' if z == 'D' else 'give_o' if z == 'O' else 'give_n')
        elif k == 'takeaway':
            add(d.get('playerId'), 'take'); (ev5 and add(d.get('playerId'), 'take5')); z = d.get('zoneCode'); add(d.get('playerId'), 'take_d' if z == 'D' else 'take_o' if z == 'O' else 'take_n')
        elif k == 'penalty':
            ty = d.get('typeCode'); ds = d.get('descKey')
            c = d.get('committedByPlayerId')
            if c in ros:
                if ds == 'fighting': add(c, 'fights')
                elif ty == 'MIN': add(c, 'pen_min')
                elif ty in ('MAJ', 'BEN', 'MIS', 'GAM'): add(c, 'pen_oth')
                if ty == 'MIN' and ds in ('hooking', 'tripping', 'holding', 'slashing', 'interference', 'holding-the-stick', 'cross-checking', 'high-sticking', 'roughing', 'boarding', 'charging', 'elbowing', 'kneeing', 'clipping', 'unsportsmanlike-conduct'): add(c, 'pen_min_' + ds.replace('-', '_'))
            dr = d.get('drawnByPlayerId')
            if dr in ros and ty != 'BEN': add(dr, 'pen_drawn')
        elif k == 'faceoff':
            w, l = d.get('winningPlayerId'), d.get('losingPlayerId')
            z = d.get('zoneCode')  # relative to the winner (event owner)
            zl = {'O': 'D', 'D': 'O', 'N': 'N'}.get(z)
            if w in ros and l in ros:
                add(w, 'fo_w'); add(w, 'fo'); add(l, 'fo')
                if ev5:
                    add(w, f'fo5_w_{z}'); add(w, f'fo5_{z}'); add(l, f'fo5_{zl}')
                elif sc in ('1451', '1541', '1531', '1351', '1441', '1331'):  # man-advantage draws: winner / loser by side
                    pass
            if ev5 and z in 'OND':
                oi = on[:, t]  # on ice at the draw
                for i in np.nonzero(oi)[0]:
                    pid = pids[i]
                    if isg[i]: continue
                    zz = z if team[i] == ow else zl
                    add(pid, f'zs_{zz}')
        elif k in ATT:
            sh_p = d.get('shootingPlayerId') if k != 'goal' else d.get('scoringPlayerId')
            tm = ros.get(sh_p, (None,))[0] if sh_p else ow
            if tm is None: tm = ow
            if k == 'blocked-shot':
                b = d.get('blockingPlayerId')
                if b in ros and ros[b][0] != tm:
                    add(b, 'blocks'); (ev5 and add(b, 'blocks5'))
            if sh_p in ros:
                add(sh_p, 'att'); (ev5 and add(sh_p, 'att5'))
                if k != 'blocked-shot':
                    add(sh_p, 'sog' if k != 'missed-shot' else 'miss')
                    x, y = d.get('xCoord'), d.get('yCoord')
                    if x is not None and y is not None:
                        dist = math.hypot(89 - abs(x), y)
                        add(sh_p, 'att_dist_sum', dist)
                        add(sh_p, 'unb', 1)
                        if dist <= 20 and abs(y) <= 22: add(sh_p, 'att_close')
                        if dist >= 40: add(sh_p, 'att_far')
                if k != 'blocked-shot' and ev5: add(sh_p, 'sog5' if k != 'missed-shot' else 'miss5')
                if k == 'goal':
                    add(sh_p, 'g'); (ev5 and add(sh_p, 'g5'))
                    for a, nm in ((d.get('assist1PlayerId'), 'a1'), (d.get('assist2PlayerId'), 'a2')): add(a, nm)
                    if ev5:
                        for a in (sh_p, d.get('assist1PlayerId'), d.get('assist2PlayerId')): add(a, 'pts5')
                if xg is not None and k != 'blocked-shot':
                    v = xg.get(p.get('eventId'))
                    if v is not None:
                        add(sh_p, 'ixg', v[0])
                        if ev5: add(sh_p, 'ixg5', v[0])
                        elif sc[:1] == '1' and sc[3:4] == '1':
                            ssk = int(sc[2]) if tm == home else int(sc[1]); osk = int(sc[1]) if tm == home else int(sc[2])
                            if ssk > osk: add(sh_p, 'ixg_pp', v[0])
            if (not ev5) and len(sc) == 4 and sc[0] == '1' and sc[3] == '1' and sc[1] in '345' and sc[2] in '345' and sc[1] != sc[2]:
                a_sk, h_sk = int(sc[1]), int(sc[2])
                oi = onice(t); x_ = 0.0
                if xg is not None and k != 'blocked-shot':
                    v = xg.get(p.get('eventId')); x_ = v[1] if v else 0.0
                for i in np.nonzero(oi)[0]:
                    if isg[i]: continue
                    mine = h_sk if team[i] == home else a_sk; theirs = a_sk if team[i] == home else h_sk
                    f = (team[i] == tm)
                    if mine > theirs:
                        if f: add(pids[i], 'pp_cf'); (k != 'blocked-shot' and add(pids[i], 'pp_xgf', x_))
                    elif mine < theirs:
                        if not f: add(pids[i], 'pk_ca'); (k != 'blocked-shot' and add(pids[i], 'pk_xga', x_))
            if ev5:
                oi = onice(t)
                x_ = 0.0
                if xg is not None and k != 'blocked-shot':
                    v = xg.get(p.get('eventId')); x_ = v[1] if v else 0.0
                unbl = k != 'blocked-shot'
                for i in np.nonzero(oi)[0]:
                    if isg[i]: continue
                    pid = pids[i]; f = (team[i] == tm)
                    add(pid, 'cf' if f else 'ca')
                    if unbl:
                        add(pid, 'ff' if f else 'fa'); add(pid, 'xgf' if f else 'xga', x_)
                    if k == 'goal': add(pid, 'gf' if f else 'ga')
                    # high-danger: unblocked within 25ft slot, via coordinates
                    x, y = d.get('xCoord'), d.get('yCoord')
                    if unbl and x is not None and y is not None and math.hypot(89 - abs(x), y) <= 25 and abs(y) <= 20:
                        add(pid, 'hdf' if f else 'hda')
    # on-ice hits at 5v5 (physical play while on the ice), for / against
    for p in pl:
        if p['typeDescKey'] == 'hit' and p.get('situationCode') == '1551':
            d = p['details']; t = sec(p['periodDescriptor']['number'], p['timeInPeriod'])
            ow = d.get('eventOwnerTeamId'); oi = onice(t)
            for i in np.nonzero(oi)[0]:
                if isg[i]: continue
                add(pids[i], 'oi_hits_f' if team[i] == ow else 'oi_hits_a')
    return list(out.values())

if __name__ == '__main__':
    gids = [int(x) for x in open(sys.argv[1]).read().split()]
    rows = []
    for g in gids:
        try:
            r = game_rows(g)
            if r: rows += r
        except Exception as e:
            print('fail', g, repr(e))
    df = pd.DataFrame(rows).fillna(0); print(df.shape); print(df.sum(numeric_only=True).to_string())
