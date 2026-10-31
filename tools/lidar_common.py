# Shared constants/helpers for the tools/lidar_*.py pipeline (see tools/lidar_README.md).
import math, os
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
LIDAR = os.path.join(DATA, 'lidar')
RAW = os.path.join(LIDAR, 'raw')

# Same world projection as tools/build_stanford.py
LAT0, LON0 = 37.42740, -122.17020
KX = 111320 * math.cos(math.radians(LAT0)); KZ = 110574

EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_SantaClaraCounty_2020'

# Outer area = the old 60 m DEM bbox; core area = requested DTM extent (+pad) holding every building.
OUTER_LL = (37.395, -122.192, 37.442, -122.148)        # lat0, lon0, lat1, lon1
CORE_XZ = (-1400.0, -1600.0, 1600.0, 1400.0)            # x0, z0, x1, z1 (world metres)

R = 6378137.0
def merc_to_ll(X, Y):
    lon = np.degrees(np.asarray(X) / R)
    lat = np.degrees(2 * np.arctan(np.exp(np.asarray(Y) / R)) - np.pi / 2)
    return lat, lon

def ll_to_merc(lat, lon):
    return R * np.radians(lon), R * np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))

def ll_to_world(lat, lon):
    return (np.asarray(lon) - LON0) * KX, -(np.asarray(lat) - LAT0) * KZ

def world_to_ll(x, z):
    return LAT0 - np.asarray(z) / KZ, LON0 + np.asarray(x) / KX

def merc_to_world(X, Y):
    return ll_to_world(*merc_to_ll(X, Y))

def world_to_merc(x, z):
    return ll_to_merc(*world_to_ll(x, z))

def outer_world():
    """Old DEM bbox expressed in world metres: x0, z0, x1, z1."""
    la0, lo0, la1, lo1 = OUTER_LL
    x0, z1 = ll_to_world(la0, lo0); x1, z0 = ll_to_world(la1, lo1)
    return float(x0), float(z0), float(x1), float(z1)
