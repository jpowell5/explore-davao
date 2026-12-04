import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsPlaceUrl,
  cleanLabelNameForGoogleMaps,
  isCtrlLeftClick,
  resolveLocalityForCoords,
} from './googleMapsLinks';

test('buildGoogleMapsPlaceUrl builds pinpoint 19z Google Maps URLs for Davao restaurants, hotels, and businesses', () => {
  const restaurantUrl = buildGoogleMapsPlaceUrl({
    name: 'Bogsers Restaurant',
    lat: 7.04462,
    lng: 125.59148,
    category: 'dining',
  });
  assert.equal(
    restaurantUrl,
    'https://www.google.com/maps/search/Bogsers%20Restaurant%2C%20Davao%20City%2C%20Philippines/@7.044620,125.591480,19z'
  );

  const hotelWithDavaoUrl = buildGoogleMapsPlaceUrl({
    name: 'Marco Polo Davao',
    lat: 7.0722,
    lng: 125.6131,
    category: 'resort',
  });
  assert.equal(
    hotelWithDavaoUrl,
    'https://www.google.com/maps/search/Marco%20Polo%20Davao%2C%20Philippines/@7.072200,125.613100,19z'
  );

  const slashBusinessUrl = buildGoogleMapsPlaceUrl({
    name: '7/11 Convenience Store',
    lat: 7.0705,
    lng: 125.6115,
    category: 'business',
  });
  assert.ok(
    !slashBusinessUrl.includes('%2F'),
    'Search path segment must not contain %2F slashes'
  );
  assert.ok(slashBusinessUrl.endsWith('/@7.070500,125.611500,19z'));
});

test('buildGoogleMapsPlaceUrl resolves Samal Island, Talikud Island, streets, and elevation-tagged districts accurately', () => {
  const samalResortUrl = buildGoogleMapsPlaceUrl({
    name: 'Babak Bamboo Beach Resort',
    lat: 7.1408,
    lng: 125.6869,
    category: 'resort',
  });
  assert.equal(
    samalResortUrl,
    'https://www.google.com/maps/search/Babak%20Bamboo%20Beach%20Resort%2C%20Samal%20Island%2C%20Philippines/@7.140800,125.686900,19z'
  );

  assert.equal(
    resolveLocalityForCoords('Coral Garden Marine Park', 6.942, 125.689),
    'Talikud Island, Samal, Philippines'
  );

  assert.equal(
    cleanLabelNameForGoogleMaps('SHRINE HILLS · 130M', 'district'),
    'Shrine Hills'
  );
  assert.equal(
    cleanLabelNameForGoogleMaps('POBLACION · DAVAO CBD', 'district'),
    'Poblacion, Davao CBD'
  );

  const districtUrl = buildGoogleMapsPlaceUrl({
    name: 'MOUNT APO · 2,954M',
    lat: 6.9875,
    lng: 125.271,
    category: 'district',
  });
  assert.equal(
    districtUrl,
    'https://www.google.com/maps/search/Mount%20Apo%2C%20Davao%2C%20Philippines/@6.987500,125.271000,14z'
  );

  const streetUrl = buildGoogleMapsPlaceUrl({
    name: 'R. Magsaysay Avenue',
    lat: 7.0736,
    lng: 125.6242,
    category: 'street',
  });
  assert.ok(streetUrl.endsWith('/@7.073600,125.624200,17z'));
});

test('isCtrlLeftClick detects Ctrl+LeftClick and Meta+LeftClick while ignoring plain clicks and right-clicks', () => {
  assert.equal(isCtrlLeftClick({ button: 0, ctrlKey: true, metaKey: false }), true);
  assert.equal(isCtrlLeftClick({ button: 0, ctrlKey: false, metaKey: true }), true);
  assert.equal(isCtrlLeftClick({ ctrlKey: true }), true);
  assert.equal(isCtrlLeftClick({ button: 0, ctrlKey: false, metaKey: false }), false);
  assert.equal(isCtrlLeftClick({ button: 2, ctrlKey: true, metaKey: false }), false);
  assert.equal(isCtrlLeftClick({ button: 1, ctrlKey: true, metaKey: false }), false);
});
