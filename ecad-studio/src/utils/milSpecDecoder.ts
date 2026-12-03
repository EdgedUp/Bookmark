export interface MilSpecDecode {
  spec: string;
  family: string;
  screening: string;
  summary: string;
}

export function decodeMilSpecPartNumber(rawPn: string): MilSpecDecode | null {
  const pn = String(rawPn ?? '').trim().toUpperCase();
  if (!pn) return null;

  if (/^5962-/.test(pn)) {
    return {
      spec: 'MIL-PRF-38535',
      family: 'DLA Standard Microcircuit Drawing (SMD)',
      screening: pn.endsWith('QXC') || pn.endsWith('EA') || pn.endsWith('YA') ? 'QML Class Q / V' : 'QML Microcircuit',
      summary: `SMD PIN ${pn} — Monolithic/Hybrid space & defense IC`,
    };
  }
  if (/^M55342/.test(pn)) {
    return {
      spec: 'MIL-PRF-55342',
      family: 'Established Reliability Chip Resistor',
      screening: 'Space / ER Grade (Thick/Thin Film)',
      summary: `${pn} — Surface-mount MIL chip resistor`,
    };
  }
  if (/^CDR\d{2}/.test(pn)) {
    return {
      spec: 'MIL-PRF-55681',
      family: 'Established Reliability Ceramic Chip Capacitor',
      screening: 'ER / Space MLCC (BP/BX/BR)',
      summary: `${pn} — Hermetic/conformal-safe ceramic chip cap`,
    };
  }
  if (/^M39003/.test(pn)) {
    return {
      spec: 'MIL-PRF-39003',
      family: 'Hermetic Solid Tantalum Capacitor (CSR13/21)',
      screening: 'Established Reliability Wet/Solid Ta',
      summary: `${pn} — Axial hermetically sealed tantalum`,
    };
  }
  if (/^D38999/.test(pn)) {
    return {
      spec: 'MIL-DTL-38999',
      family: 'Circular Subminiature High-Density Connector',
      screening: 'MIL-DTL-38999 Series III / I / II',
      summary: `${pn} — Environmental scoop-proof circular connector`,
    };
  }
  if (/^M55302/.test(pn)) {
    return {
      spec: 'MIL-DTL-55302',
      family: 'Two-Piece Printed Wiring Board Connector',
      screening: 'High-Rel Aerospace Backplane / Header',
      summary: `${pn} — Board-level pin/socket connector`,
    };
  }
  if (/^(JANS|JANTXV|JANTX|JAN)/.test(pn)) {
    const tier = pn.startsWith('JANS')
      ? 'JANS (Space-Level)'
      : pn.startsWith('JANTXV')
        ? 'JANTXV (Pre-Cap Visual)'
        : pn.startsWith('JANTX')
          ? 'JANTX (TX Screened)'
          : 'JAN';
    return {
      spec: 'MIL-PRF-19500',
      family: 'Semiconductor Discrete (Transistor / Diode)',
      screening: tier,
      summary: `${pn} — Qualified discrete semiconductor (${tier})`,
    };
  }
  if (/^M27\//.test(pn)) {
    return {
      spec: 'MIL-PRF-27',
      family: 'Transformer & Inductor (Audio / Power)',
      screening: 'MIL-PRF-27 (check MIL-STD-981 for Space)',
      summary: `${pn} — Magnetic inductor/transformer`,
    };
  }
  if (/^MIL-PRF-55310/.test(pn) || /^M55310/.test(pn)) {
    return {
      spec: 'MIL-PRF-55310',
      family: 'Crystal Oscillator (Hermetic)',
      screening: 'Class 1 / Class 2 Space & Avionics',
      summary: `${pn} — Qualified clock oscillator`,
    };
  }
  if (/^M39024/.test(pn)) {
    return {
      spec: 'MIL-DTL-39024',
      family: 'Printed Circuit Test Point Jack',
      screening: 'MIL-DTL-39024 Qualified',
      summary: `${pn} — Turret / PCB test jack`,
    };
  }
  return null;
}
