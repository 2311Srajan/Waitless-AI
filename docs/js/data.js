/*
 * WAITLESS AI — demo locations.
 * Queue numbers are SIMULATED from typical demand curves; they are not live data from these places.
 * counters = service desks open, avgServiceMin = minutes per person, peakArrivalsPerHour = arrivals in the busiest hour.
 */
(function (root) {
  'use strict';
  root.WAITLESS_LOCATIONS = [
    { id: 'aiims-bhopal', name: 'AIIMS Bhopal', unit: 'OPD Registration', city: 'Bhopal', category: 'hospital', counters: 8, avgServiceMin: 4, peakArrivalsPerHour: 120, open: 8, close: 14 },
    { id: 'hamidia-bhopal', name: 'Hamidia Hospital', unit: 'OPD Registration', city: 'Bhopal', category: 'hospital', counters: 7, avgServiceMin: 4.5, peakArrivalsPerHour: 95, open: 8, close: 14 },
    { id: 'my-indore', name: 'MY Hospital', unit: 'OPD Registration', city: 'Indore', category: 'hospital', counters: 9, avgServiceMin: 4, peakArrivalsPerHour: 140, open: 8, close: 14 },
    { id: 'dh-rewa', name: 'District Hospital', unit: 'OPD', city: 'Rewa', category: 'hospital', counters: 4, avgServiceMin: 5, peakArrivalsPerHour: 45, open: 9, close: 14 },
    { id: 'psk-bhopal', name: 'Passport Seva Kendra', unit: 'Document verification', city: 'Bhopal', category: 'government', counters: 10, avgServiceMin: 12, peakArrivalsPerHour: 55, open: 9, close: 17 },
    { id: 'rto-indore', name: 'RTO', unit: 'Driving licence counter', city: 'Indore', category: 'government', counters: 5, avgServiceMin: 8, peakArrivalsPerHour: 40, open: 10, close: 17 },
    { id: 'aadhaar-indore', name: 'Aadhaar Seva Kendra', unit: 'Enrolment & update', city: 'Indore', category: 'government', counters: 5, avgServiceMin: 12, peakArrivalsPerHour: 26, open: 9, close: 18 },
    { id: 'bank-bhopal', name: 'Bank branch, MP Nagar', unit: 'Cash & passbook', city: 'Bhopal', category: 'bank', counters: 4, avgServiceMin: 6, peakArrivalsPerHour: 36, open: 10, close: 16 },
    { id: 'lab-indore', name: 'City Diagnostic Lab', unit: 'Sample collection', city: 'Indore', category: 'lab', counters: 3, avgServiceMin: 5, peakArrivalsPerHour: 40, open: 7, close: 20 },
    { id: 'rly-bhopal', name: 'Bhopal Junction', unit: 'Reservation counter', city: 'Bhopal', category: 'transport', counters: 4, avgServiceMin: 5, peakArrivalsPerHour: 52, open: 8, close: 20 }
  ];
  root.WAITLESS_CATEGORIES = {
    hospital: { label: 'Hospital', icon: '✚' },
    government: { label: 'Government', icon: '⌂' },
    bank: { label: 'Bank', icon: '₹' },
    lab: { label: 'Lab', icon: '⚗' },
    transport: { label: 'Transport', icon: '⇆' }
  };
})(typeof self !== 'undefined' ? self : this);
