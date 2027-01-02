from pathlib import Path
import re, json
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text()
def between(start,end):
    i=html.index(start); j=html.index(end,i+len(start))
    return html[i:j]
parts=[
 between('function key(d)','selected=key(current)'),
 between('function fromKey(s)','function plus(d,n)'),
 between("var API_URL=", "var sessionToken="),
 between("async function call(name)", "// AS Déplacements"),
 between("var asTLOfficialPlaces=", "// Android only: share"),
 between("function asLauncherDutyState(", "if(/\\bASLauncherAndroid"),
 between("function reminderLead(kind)", "var asWorkView=null;"),
 between("function asMatchingWork(", "function updateWorkPosition("),
 between("function readTLHours(", "function asTLTimingText("),
 between("function asDutyBounds(", "function asPrepMinutes("),
 between("var TL_DAY_CODES=", "function absenceInfo("),
 between("var NOTE_SEPARATOR=", "function trancheText("),
 between("function asDetailVehicle(", "// Adapter la taille")
]
# This generated page is not a second calendar: it runs the same calculation
# against the authenticated Calendar WebView's own storage, never writes to it.
scripts=re.findall(r'<script src="(\./tl-(?:relay|lines|tranche-route)[^"]+)" defer></script>',html)
assert len(scripts)==3,scripts
runtime=(root/'tools/launcher-bridge-runtime.js').read_text()
page='<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AS Calendrier · Liaison locale</title>\n'
page+=''.join('<script src="'+s+'" defer></script>\n' for s in scripts)
page+='</head><body><script>\n// Generated from index.html. Do not edit manually.\n(function(){"use strict";\nvar personalDriver="",sessionToken="",records=[],asWorkView=null;\n'
# Depot routing requires the same public coordinates as the full calendar.
# Extract the static array only, without mounting the journey planner dialog.
places=(root/'tl-deplacements-v63.js').read_text()
stops,_=json.JSONDecoder().raw_decode(places.split('const TL_STOPS=',1)[1].lstrip())
coords={}
for name,lat,lon,*rest in stops:
    coords.setdefault(name,[lat,lon])
assert coords
page+='const stopCoords=new Map('+json.dumps(list(coords.items()),ensure_ascii=True,separators=(',',':')).replace('<',r'\u003c')+');\n'
page+='window.asTLStopCoord=name=>stopCoords.get(name)||null;\n'
page+='\n'.join(parts)+'\n'+runtime+'\n})();\n</script></body></html>\n'
(root/'launcher-bridge.html').write_text(page)
