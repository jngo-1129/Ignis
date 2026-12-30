"""Build the road network for the 2018 Camp Fire replay, as mapped that day.

Overpass can answer as of a past date, so this is OpenStreetMap on the morning
of the fire: streets lost or added since are not in it. Every street is kept on
the ridge, where people are leaving from, and around each shelter. Between them
only through roads are, which keeps the file and the route search small.

    ./.venv/Scripts/python.exe -m backend.routing.cache_camp

Needs the network and backend/routing/requirements.txt. Never run by the API.
"""
import gzip
from pathlib import Path
import tempfile

from ..camp_area import AREA, OSM_DATE, RIDGE
from ..shelters.historical import read_shelters
from .roads import CAMP_PATH

DRIVE = ('["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road)(_link)?$"]'
         '["access"!~"private|no"]["motor_vehicle"!~"no"]["area"!~"yes"]')
THROUGH = ('["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"]'
           '["access"!~"private|no"]["area"!~"yes"]')
SHELTER_RADIUS_M = 1200


def trim(graph):
    """Drop roads that leave the modeled area, then anything that strands.

    A road past the box would never meet a hazard polygon, so it would look
    safe. Strongly connected: every kept node can be both left and reached.
    """
    import osmnx as ox
    from shapely.geometry import LineString, box

    inside = box(*AREA)
    graph = graph.copy()
    graph.remove_edges_from([(u, v, k) for u, v, k, edge in graph.edges(keys=True, data=True)
                             if not inside.covers(edge.get('geometry') or LineString(
                                 (graph.nodes[n]['x'], graph.nodes[n]['y']) for n in (u, v)))])
    return ox.truncate.largest_component(graph, strongly=True)


def main():
    import networkx as nx
    import osmnx as ox

    ox.settings.overpass_settings = (
        f'[out:json][timeout:{{timeout}}]{{maxsize}}[date:"{OSM_DATE}"]')
    ox.settings.use_cache = False
    keep = dict(simplify=False, retain_all=True, truncate_by_edge=True)
    parts = [ox.graph_from_bbox(AREA, custom_filter=THROUGH, **keep),
             ox.graph_from_bbox(RIDGE, custom_filter=DRIVE, **keep)]
    parts += [ox.graph_from_point((s.lat, s.lon), dist=SHELTER_RADIUS_M, custom_filter=DRIVE, **keep)
              for s in read_shelters()]
    graph = trim(ox.simplify_graph(nx.compose_all(parts)))
    graph = ox.routing.add_edge_travel_times(ox.routing.add_edge_speeds(graph))
    graph.graph.update(osm_date=OSM_DATE, source='OpenStreetMap contributors, ODbL')
    save(graph)


def save(graph):
    import osmnx as ox

    with tempfile.TemporaryDirectory() as folder:
        plain = Path(folder) / 'camp.graphml'
        ox.io.save_graphml(graph, filepath=plain)
        # mtime=0 so an unchanged network rebuilds to the same bytes.
        CAMP_PATH.write_bytes(gzip.compress(plain.read_bytes(), mtime=0))
    print(f'Saved {CAMP_PATH}: {len(graph)} nodes, {graph.number_of_edges()} edges, '
          f'{CAMP_PATH.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
