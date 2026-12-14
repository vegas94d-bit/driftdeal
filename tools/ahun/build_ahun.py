#!/usr/bin/env python3
"""Build candidate Big Akhun road centerline from OpenStreetMap."""
from __future__ import annotations
import heapq, json, math, time, urllib.parse, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'locations'/'ahun'/'generated'
BBOX=(43.535,39.795,43.558,39.850) # south, west, north, east
START=(43.540444,39.804925) # lat, lon; Sputnik access reference
FINISH=(43.550395,39.843507) # lat, lon; summit reference
ALLOWED={'primary','secondary','tertiary','unclassified','residential','service','track','living_street'}
EXCLUDED={'footway','path','steps','cycleway','pedestrian','construction'}
OVERPASS='https://overpass-api.de/api/interpreter'
def haversine(a,b):
 r=6371008.8; p1,p2=math.radians(a[0]),math.radians(b[0]); dp=math.radians(b[0]-a[0]); dl=math.radians(b[1]-a[1]); h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2; return 2*r*math.asin(math.sqrt(h))
def fetch_osm():
 s,w,n,e=BBOX; q=f'[out:json][timeout:90];way["highway"]({s},{w},{n},{e});(._;>;);out body;'; data=urllib.parse.urlencode({'data':q}).encode(); req=urllib.request.Request(OVERPASS,data=data,headers={'User-Agent':'Driftdeal-Ahun-LevelBuilder/1.0'});
 with urllib.request.urlopen(req,timeout=120) as response: return json.loads(response.read())
def build_graph(osm):
 nodes={e['id']:(e['lat'],e['lon']) for e in osm['elements'] if e['type']=='node'}; graph={}; ways=[]
 for way in (e for e in osm['elements'] if e['type']=='way'):
  tags=way.get('tags',{}); hw=tags.get('highway',''); refs=way.get('nodes',[])
  if hw in EXCLUDED or hw not in ALLOWED or len(refs)<2 or any(x not in nodes for x in refs): continue
  ways.append(way)
  for a,b in zip(refs,refs[1:]):
   d=haversine(nodes[a],nodes[b]); penalty=1.0 if hw in {'primary','secondary','tertiary','unclassified','residential'} else 1.12; cost=d*penalty
   graph.setdefault(a,[]).append((b,cost)); graph.setdefault(b,[]).append((a,cost))
 return nodes,graph,ways
def nearest(nodes,anchor): return min(nodes,key=lambda k:haversine(nodes[k],anchor))
def shortest(graph,start,finish):
 dist={start:0.0}; prev={}; q=[(0.0,start)]
 while q:
  cost,u=heapq.heappop(q)
  if u==finish: break
  if cost!=dist.get(u): continue
  for v,w in graph.get(u,[]):
   alt=cost+w
   if alt<dist.get(v,float('inf')): dist[v]=alt; prev[v]=u; heapq.heappush(q,(alt,v))
 if finish not in dist: raise RuntimeError('No connected drivable OSM route between anchors.')
 path=[finish]; cur=finish
 while cur!=start: cur=prev[cur]; path.append(cur)
 return path[::-1]
def feat(coords,props): return {'type':'Feature','properties':props,'geometry':{'type':'LineString','coordinates':coords}}
def main():
 OUT.mkdir(parents=True,exist_ok=True); osm=fetch_osm(); nodes,graph,ways=build_graph(osm)
 if not graph: raise RuntimeError('OSM query returned no usable road graph.')
 a,b=nearest(nodes,START),nearest(nodes,FINISH); path=shortest(graph,a,b); coords=[[nodes[x][1],nodes[x][0]] for x in path]
 length=sum(haversine((coords[i][1],coords[i][0]),(coords[i+1][1],coords[i+1][0])) for i in range(len(coords)-1))
 route={'type':'FeatureCollection','name':'Big Akhun candidate route','features':[feat(coords,{'kind':'candidate_centerline','source':'OpenStreetMap','start_node':a,'finish_node':b,'length_m':round(length,1)})]}
 net=[]
 for way in ways:
  line=[[nodes[x][1],nodes[x][0]] for x in way.get('nodes',[]) if x in nodes]
  if len(line)>=2:
   t=way.get('tags',{}); net.append(feat(line,{'osm_way_id':way['id'],'highway':t.get('highway'),'name':t.get('name','')}))
 (OUT/'route.geojson').write_text(json.dumps(route,ensure_ascii=False,indent=2)); (OUT/'network.geojson').write_text(json.dumps({'type':'FeatureCollection','features':net},ensure_ascii=False,indent=2))
 report={'source':'OpenStreetMap via Overpass API','license':'ODbL 1.0; attribution required','retrieved_unix':int(time.time()),'bbox_south_west_north_east':BBOX,'start_anchor_lat_lon':START,'finish_anchor_lat_lon':FINISH,'snapped_start_node':a,'snapped_finish_node':b,'route_nodes':len(path),'network_ways':len(ways),'route_length_m':round(length,1),'validation':'candidate only; visually inspect against OSM before production use'}
 (OUT/'build_report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)); print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__': main()
