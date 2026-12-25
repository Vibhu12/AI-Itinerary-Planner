// Curated demonstration catalogue: named attractions from Rajasthan Tourism.
// Generic meal/shopping stops are suggestions, not verified businesses.
// Durations are sample estimates. No current price, opening or accessibility claim.
const areas = [
  ['Old city', [
    ['City Palace','culture',100,'Explore the palace complex.'],
    ['Jagdish Temple','culture',45,'Visit the temple, subject to access.'],
    ['Bagore ki Haveli','culture',70,'Explore the heritage building.'],
    ['Gangaur Ghat','outdoors',45,'Take a lakeside walk.'],
    ['Old city meal break','food',60,'Choose a restaurant after checking current details.'],
  ]],
  ['Southern Lake Pichola', [
    ['Doodh Talai Lake','outdoors',55,'Spend time beside the lake.'],
    ['Manikya Lal Verma Garden','outdoors',45,'Walk in the garden.'],
    ['Deen Dayal Upadhyay Park','outdoors',45,'Enjoy the park, checking access.'],
    ['Lake Pichola waterfront','outdoors',60,'Pause beside the lake.'],
    ['Pichola area café break','food',60,'Choose a café with current availability.'],
  ]],
  ['Fateh Sagar', [
    ['Fateh Sagar lakeside promenade','outdoors',60,'Enjoy a lakeside stroll.'],
    ['Nehru Garden','outdoors',60,'Check boat service and access.'],
    ['Pratap Memorial, Moti Magri','culture',70,'See the memorial.'],
    ['Fateh Sagar snack break','food',45,'Choose a local food stall.'],
    ['Fateh Sagar local shopping break','shopping',45,'Browse available local stalls.'],
  ]],
  ['Northern city', [
    ['Saheliyon ki Bari','outdoors',60,'Explore the gardens.'],
    ['Bharatiya Lok Kala Mandal','culture',75,'Check the cultural museum schedule.'],
    ['Sukhadia Circle','outdoors',45,'Explore the public square.'],
    ['Northern city meal break','food',60,'Choose a local meal option.'],
    ['Northern city handicraft shopping','shopping',45,'Browse shops as available.'],
  ]],
  ['Western hills and crafts', [
    ['Shilpgram','culture',100,'Explore the rural arts and crafts complex.'],
    ['Shilpgram craft shopping','shopping',60,'Browse participating craft sellers.'],
    ['Sajjangarh Monsoon Palace','culture',80,'Visit the palace subject to access.'],
    ['Western hills scenic break','outdoors',55,'Choose a public viewpoint safely.'],
    ['Western Udaipur meal break','food',60,'Plan a meal in the area.'],
  ]],
  ['Gulab Bagh and city markets', [
    ['Gulab Bagh','outdoors',75,'Walk in the garden.'],
    ['Navlakha Mahal','culture',60,'Check visitor access.'],
    ['Bapu Bazaar','shopping',60,'Browse the market.'],
    ['Surajpole market','shopping',50,'Explore local shops.'],
    ['City centre meal break','food',60,'Choose a restaurant after checking details.'],
  ]],
  ['Ahar and eastern city', [
    ['Ahar Museum','culture',60,'Check the museum opening hours.'],
    ['Ahar Cenotaphs','culture',60,'Explore the heritage site if open.'],
    ['Ahar area local shopping','shopping',45,'Browse local shops.'],
    ['Eastern Udaipur meal break','food',60,'Choose an available restaurant.'],
    ['Eastern Udaipur outdoor break','outdoors',45,'Find a suitable public outdoor space.'],
  ]],
];

export const udaipur = {
  name:'Udaipur', country:'India', resort:'Udaipur', maxDays:7,
  source:'https://www.tourism.rajasthan.gov.in/udaipur.html',areas,
};
