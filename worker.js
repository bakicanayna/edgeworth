importScripts('engine.js');
onmessage=({data})=>{
 try{let R=certify(data);if(R.kind==='linear')R.geometry=geometry(R);postMessage(R)}
 catch(e){postMessage({error:e.message})}
};
