'use strict';
importScripts('engine.js?v=2','equilibrium.js?v=2');
let model;
onmessage=({data})=>{
  const {type,id}=data;
  try{
    if(type==='solve'){
      postMessage({type,id,result:findEquilibrium(model,data.wx,data.wy)});
    }else{
      model=certify(data.input);
      if(model.kind==='linear')model.geometry=geometry(model);
      postMessage({type,result:model});
    }
  }catch(error){
    postMessage({type,id,error:error.message});
  }
};
