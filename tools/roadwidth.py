# Road cross-sections from OSM tags, measured against satellite imagery of the campus (see AGENTS-LOG, roads 1:1).
# Shared by build_stanford.py (painted ground) and build_furniture.py (kerbside signs).
#   Measured curb to curb: Campus Drive (2 lanes + bike lane, one-way) 8.5 m, Campus Drive East 8.2 m,
#   Santa Teresa (1+1, bike lanes both) 10.8 m, Jane Stanford Way (1+1) 7.0 m, Lomita (1+1) 7.3 m,
#   Palm Drive 13.2 m on every segment (lanes 2-4, bike lanes both, 4.7 m palm strips), so it is an override.
# Every sample fits lanes x 3.2 m + bike lanes x 1.7 m + parking x 2.2 m + 0.3 m gutter a side within ~0.4 m.
import re

LANE, BIKE, PARK, GUTTER = 3.2, 1.7, 2.2, 0.3
# paths and fallbacks (m); car roads only use these when the tags say nothing about lanes
WIDTH = {'primary': 14, 'primary_link': 8, 'secondary': 10, 'tertiary': 8, 'residential': 7, 'unclassified': 6, 'living_street': 5,
         'service': 4.5, 'pedestrian': 6, 'footway': 2.4, 'cycleway': 3, 'path': 1.8, 'steps': 2.5, 'track': 3, 'bridleway': 2}
CAR = {'primary', 'primary_link', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'}
SIDEWALK_W = 1.8  # footway=sidewalk: campus sidewalks measure 1.6-2.5 m
# Per-road overrides measured from the imagery, by OSM name: carriageway width and bike lanes (left, right).
OVERRIDE = {'Palm Drive': {'w': 13.2, 'bike': (1, 1), 'strip': 4.7}}


def num(v):
    m = re.match(r'\s*([0-9.]+)', v or '')
    return float(m.group(1)) if m else None


def lanes_of(t):
    """(backward, forward) car lanes, relative to the way's drawing direction."""
    hw = t.get('highway'); ow = t.get('oneway') in ('yes', '1', '-1') or t.get('junction') == 'roundabout'
    n = int(num(t.get('lanes')) or 0)
    f, b = int(num(t.get('lanes:forward')) or 0), int(num(t.get('lanes:backward')) or 0)
    if ow:
        n = n or 1
        return (n, 0) if t.get('oneway') == '-1' else (0, n)
    if f or b: return b or max(1, n - f), f or max(1, n - b)
    if n: return n // 2, n - n // 2
    return (0, 0) if hw in ('service', 'living_street') else (1, 1)


def side(t, key, yes):
    """(left, right) flags for a sided tag family like cycleway / parking."""
    both = t.get(f'{key}:both') or t.get(key)
    l, r = t.get(f'{key}:left') or both, t.get(f'{key}:right') or both
    return int(l in yes), int(r in yes)


def cross_section(t):
    """Carriageway layout of a car road: {w, back, fwd, bike: (l, r), park: (l, r)}; w is curb to curb."""
    hw = t.get('highway')
    back, fwd = lanes_of(t)
    bike = side(t, 'cycleway', ('lane', 'opposite_lane'))
    if t.get('oneway') in ('yes', '1') and t.get('cycleway') == 'lane' and not t.get('cycleway:left'): bike = (0, 1)  # one-way: kerb side only
    park = side(t, 'parking', ('lane', 'parallel', 'on_street', 'half_on_kerb'))
    pl = side(t, 'parking:lane', ('parallel', 'diagonal', 'perpendicular'))
    park = (park[0] or pl[0], park[1] or pl[1])
    o = OVERRIDE.get(t.get('name'))
    if o and hw in ('secondary', 'tertiary', 'unclassified'):
        return {'w': o['w'], 'back': back or 1, 'fwd': fwd or 1, 'bike': o['bike'], 'park': (0, 0)}
    w = num(t.get('width'))
    if not w:
        if back + fwd == 0: w = WIDTH[hw]  # service and living streets: one shared surface
        else: w = max(4.2, (back + fwd) * LANE + sum(bike) * BIKE + sum(park) * PARK + 2 * GUTTER)  # one-lane links measure 4-4.5 m
    return {'w': round(w, 2), 'back': back, 'fwd': fwd, 'bike': bike, 'park': park}


def width(t):
    hw = t.get('highway')
    if hw in CAR: return cross_section(t)['w']
    if hw == 'footway' and t.get('footway') == 'sidewalk' and not num(t.get('width')): return SIDEWALK_W
    return num(t.get('width')) or WIDTH[hw]
