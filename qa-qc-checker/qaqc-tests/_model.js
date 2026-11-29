"use strict";

function cleanModel(){
  return {
    _shape: "robust",
    pipes: [
      { fromId:"I-1", toId:"MH-1", size:18, width:"", shape:"circular", barrelCount:1,
        length:120, usInvert:312.50, dsInvert:311.90, angle:30, n:0.013,
        _structureType:"inlet", _rim:318.00, _inflowAngle1:"", _inflowAngle2:"",
        _capturedQOverride:"" },
      { fromId:"I-2", toId:"MH-1", size:18, width:"", shape:"circular", barrelCount:1,
        length:100, usInvert:312.40, dsInvert:311.90, angle:90, n:0.013,
        _structureType:"inlet", _rim:317.50, _inflowAngle1:"", _inflowAngle2:"",
        _capturedQOverride:"" },
      { fromId:"MH-1", toId:"OUT-1", size:24, width:"", shape:"circular", barrelCount:1,
        length:150, usInvert:311.90, dsInvert:311.10, angle:0, n:0.013,
        _structureType:"manhole", _rim:316.80, _inflowAngle1:30, _inflowAngle2:90,
        _capturedQOverride:"" },
    ],
    structures: [
      { structureId:"I-1",   type:"inlet",   rim:318.00, capturedQOverride:"" },
      { structureId:"I-2",   type:"inlet",   rim:317.50, capturedQOverride:"" },
      { structureId:"MH-1",  type:"manhole", rim:316.80, capturedQOverride:"" },
      { structureId:"OUT-1", type:"outfall", rim:"",     capturedQOverride:"" },
    ],
    drainage: [
      { structureId:"I-1", area:0.80, C:0.65, tc:9.0 },
      { structureId:"I-2", area:0.60, C:0.70, tc:8.0 },
    ],
    config: {
      junctionAngleRule:"smaller-loss", hglCrownCeilingRule:"crown-plus-1ft",
      hglMethod:"HEC-22 EGL (d/s crown floor)",
      projectName:"Test Project", templateShape:"robust", contractVersion:2,
    },
    hydraulics: { jurisdiction:"MCDOT", pipeStorm:"10yr" },
    tr55Segments: [], outletStructures: [], outletDevices: [],
    rainfallSettings: { "Rainfall Source":"MDSHA", "Design Storm":"10yr",
                        "Designer":"KN", "Date":"2026-11-28",
                        "Tailwater Condition":"free outfall" },
  };
}

function withDefect(mutate){
  const m = JSON.parse(JSON.stringify(cleanModel()));
  mutate(m);
  return m;
}

function cleanRecomputed(model){
  const m = model || cleanModel();
  return {
    pipes: m.pipes.map(p => ({
      fromId:p.fromId, toId:p.toId,
      designQ: 4.00, qFull: 9.00, velocity: 5.00,
      hgl: Number(p.dsInvert) + 1.00,
    })),
    drainage: m.drainage.map(d => ({
      structureId:d.structureId, tc:Number(d.tc), intensity:5.50, q:4.00,
    })),
    structures: m.structures.map(s => ({
      structureId:s.structureId, hgl:313.00, egl:313.20, loss:0.10,
    })),
    stored: {
      pipes: m.pipes.map(() => ({ designQ:4.00, qFull:9.00, velocity:5.00, hgl:null })),
      drainage: m.drainage.map(d => ({ tc:Number(d.tc), intensity:5.50, q:4.00 })),
    },
  };
}

module.exports = { cleanModel, withDefect, cleanRecomputed };
