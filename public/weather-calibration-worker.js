'use strict';
importScripts('thermal-engine.js?v=1.0.0','weather-calibration.js?v=1.0.0');
onmessage=e=>{try{const {snapshot,weather,plan,kind}=e.data;const result=kind==='validate'?EnergyWeatherCalibration.compare(snapshot,weather,plan):EnergyWeatherCalibration.fit(snapshot,weather,plan,n=>postMessage({progress:n}));postMessage({result});}catch(err){postMessage({error:err.message});}};
