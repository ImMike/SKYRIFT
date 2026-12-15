export const kits = {
  flare: {
    role:'Gunslinger',hp:110,damage:12,
    skills:[
      ['Twin pulse',0,'Alternate sidearms at 6 rounds per second. Each shot deals 100% damage.'],
      ['Rail flash',3,'Punch through cover for 300% damage, plus 120% for each prior target.'],
      ['Slip roll',4,'Roll in your movement direction. Evade all damage for 0.38 seconds.'],
      ['Overdrive',9,'Stun with a volley of 6 shots. Attack speed adds shots and shortens their interval.']
    ]
  },
  kite:{
    role:'Sky archer',hp:90,damage:12,
    skills:[
      ['Wind seeker',0,'Sprint and fire homing arrows for 150% damage. Locks on within 60 m.'],
      ['Prism disc',7,'Bounce between up to six foes for 250% damage, gaining 10% per bounce.'],
      ['Skyfold',7,'Warp in the direction you aim, even straight up. Resets your fall.'],
      ['Cloudburst',12,'Leap and hover. Aim at the ground, then click to rain slowing arrows for 225% damage per second.']
    ]
  },
  rig:{
    role:'Machinist',hp:130,damage:14,
    skills:[
      ['Arc cluster',0,'Hold to charge up to 8 bouncing plasma bombs. Release to fire for 100% each.'],
      ['Flux mine',8,'Place a mine. Deals 300% damage, or 900% when fully armed after 3s. Four stocks.'],
      ['Glasshouse',25,'Raise a 10 m dome for 15 seconds. Stops incoming projectiles at its surface.'],
      ['Watchtower',30,'Deploy a sentry with your full live inventory and independent hit effects. Two stocks.']
    ]
  }
}
export const keys=['LMB','RMB','Q','R']
export const difficulties=['Easy','Normal','Hard','Very hard','Insane','Impossible','I see you','Hahahaha']
export const bossNames={golem:'The Cragwalker',jelly:'Veil of Tides',worm:'Cinder Maw',regent:'Orrery of Ash'}
export const tiers=['Common','Uncommon','Legendary','Boss','Lunar']
export const formatTime=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`
