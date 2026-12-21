'use strict';
importScripts('thermal-engine.js?v=0.5.32','weather-calibration.js?v=0.5.32');
onmessage=e=>{try{const {snapshot,weather,plan,kind}=e.data;const result=kind==='validate'?EnergyWeatherCalibration.compare(snapshot,weather,plan):EnergyWeatherCalibration.fit(snapshot,weather,plan,n=>postMessage({progress:n}));postMessage({result});}catch(err){postMessage({error:err.message});}};
