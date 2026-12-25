import {udaipur} from './india-catalog.mjs';
export const interests = {culture:'Culture', food:'Local food', outdoors:'Outdoors', shopping:'Shopping'};
export const paces = {relaxed:'Relaxed', balanced:'Balanced'};
export const groups = {solo:'Solo', couple:'Couple', friends:'Friends', family:'Family'};

export const cities = {
  udaipur,
  mallorca: {
    name:'Mallorca', country:'Spain', resort:'Palma area', image:'mallorca',
    source:'https://www.spain.info/en/destination/majorca/',
    areas:[
      ['Palma old town', [
        ['Palma Cathedral','culture',90,'Explore the cathedral overlooking the old harbour.','La Seu Palma de Mallorca'],
        ['Royal Palace of La Almudaina','culture',70,'Visit the palace next to the cathedral.','Palacio Real de La Almudaina Palma'],
        ['Mercat de l’Olivar','food',55,'Browse local produce and market food stalls.','Mercat de l’Olivar Palma'],
        ['Passeig del Born','shopping',50,'Browse boutiques along the tree-lined avenue.','Passeig del Born Palma'],
        ['Es Baluard Museum','culture',75,'See modern art within the old city walls.','Es Baluard Palma'],
        ['Parc de la Mar','outdoors',40,'Walk around the lagoon below the cathedral.'],
        ['Plaça Major','shopping',45,'Explore the square and its pedestrian shopping streets.','Plaça Major Palma'],
      ]],
      ['Palma waterfront', [
        ['Santa Catalina Market','food',55,'Make time for a bite near the market stalls.','Mercat de Santa Catalina Palma'],
        ['Paseo Marítimo','outdoors',60,'Walk along Palma’s waterfront promenade.','Passeig Marítim Palma'],
        ['Bellver Castle','culture',100,'See the circular hilltop castle and city views.','Castell de Bellver Palma'],
        ['Portixol waterfront','food',75,'Stop for lunch near the seafront.','Portixol Palma restaurants'],
        ['Can Pere Antoni Beach','outdoors',70,'Spend part of the day by the city beach.'],
        ['Joan Miró Foundation','culture',80,'Explore the artist’s studios and collections.','Fundació Miró Mallorca'],
        ['Cala Major Beach','outdoors',60,'Take a beach break on the western side of the bay.'],
      ]],
      ['Sóller valley', [
        ['Port de Sóller promenade','outdoors',70,'Walk the waterfront around the sheltered bay.'],
        ['Sóller market square','food',60,'Take a coffee break around Plaça de la Constitució.','Plaça de la Constitució Sóller'],
        ['Can Prunera Museum','culture',70,'Check the museum’s current exhibitions before visiting.','Can Prunera Sóller'],
        ['Jardí Botànic de Sóller','outdoors',80,'Explore the botanical garden and its island plant collection.'],
        ['Sóller town shops','shopping',55,'Look for local produce and crafts in the town centre.','shopping Sóller town centre'],
        ['Sóller historic tram','culture',45,'Consider taking the tram between the town and port. Check its timetable.','Tram de Sóller'],
        ['Platja d’en Repic','outdoors',70,'Make time by the water at the western end of the bay.','Platja den Repic Port de Sóller'],
      ]],
    ],
  },
  tenerife: {
    name:'Tenerife', country:'Spain', resort:'Costa Adeje', image:'tenerife',
    source:'https://www.webtenerife.com/',
    areas:[
      ['Costa Adeje', [
        ['Playa del Duque','outdoors',80,'Take an unhurried beach break.','Playa del Duque Costa Adeje'],
        ['Plaza del Duque','shopping',60,'Browse shops around the open-air centre.','Plaza del Duque Costa Adeje'],
        ['La Caleta seafront','food',85,'Look for a seafood lunch near the waterfront.','La Caleta Tenerife restaurants'],
        ['Playa de Fañabé','outdoors',85,'Walk the promenade or spend time on the beach.'],
        ['Puerto Colón marina','outdoors',60,'Walk around the marina and watch the boats.','Puerto Colón Tenerife'],
        ['Siam Mall','shopping',70,'Browse shops near Costa Adeje.','Siam Mall Tenerife'],
        ['Torviscas promenade cafés','food',55,'Plan a café stop along the shore.','cafés Playa de Torviscas Tenerife'],
      ]],
      ['Los Cristianos & Las Américas', [
        ['Playa de Las Vistas','outdoors',80,'Spend time on the sheltered beach.','Playa de las Vistas Tenerife'],
        ['Los Cristianos old town','culture',60,'Explore the streets behind the harbour.','Los Cristianos town centre Tenerife'],
        ['Los Cristianos harbour restaurants','food',75,'Take a lunch break near the port.','Los Cristianos harbour restaurants'],
        ['Golden Mile','shopping',70,'Browse the shopping area in Playa de las Américas.','Golden Mile Playa de las Americas Tenerife'],
        ['Arona Pyramid','culture',65,'Check the auditorium’s events and ticket availability.','Piramide de Arona Tenerife'],
        ['Playa del Camisón','outdoors',70,'Relax by the small beach between the resorts.'],
        ['Las Américas surf promenade','outdoors',60,'Watch the surf from the promenade.','Playa de las Americas surf promenade'],
      ]],
      ['La Laguna', [
        ['La Laguna old town','culture',90,'Walk the historic streets around San Agustín.','Calle San Agustín La Laguna Tenerife'],
        ['Cathedral of La Laguna','culture',60,'Visit the cathedral in the historic centre.','Catedral de La Laguna Tenerife'],
        ['Plaza del Adelantado','outdoors',40,'Take a break in the tree-lined square.','Plaza del Adelantado La Laguna'],
        ['Mercado Municipal de La Laguna','food',65,'Browse the market for local ingredients or a snack.'],
        ['Casa Lercaro','culture',75,'Explore the island history museum.','Museo de Historia de Tenerife Casa Lercaro'],
        ['Calle Herradores','shopping',55,'Browse shops in the pedestrian centre.','Calle Herradores La Laguna'],
        ['La Laguna cafés','food',65,'Leave time for lunch or coffee in the old town.','cafés San Cristóbal de La Laguna'],
      ]],
    ],
  },
  algarve: {
    name:'Algarve', country:'Portugal', resort:'Lagos', image:'algarve',
    source:'https://www.visitportugal.com/en/destinos/algarve',
    areas:[
      ['Lagos old town & marina', [
        ['Lagos Municipal Market','food',60,'Browse the market and look for local produce.','Mercado Municipal de Lagos Portugal'],
        ['Mercado de Escravos museum','culture',70,'Visit the museum to learn about the local history of slavery.','Museu Mercado de Escravos Lagos'],
        ['Igreja de Santo António','culture',75,'See the church interior and adjacent museum.','Igreja de Santo António Lagos Portugal'],
        ['Lagos Marina','outdoors',55,'Walk the promenade beside the marina.','Marina de Lagos Portugal'],
        ['Rua 25 de Abril','shopping',60,'Browse local shops in central Lagos.','Rua 25 de Abril Lagos Portugal'],
        ['Forte da Ponta da Bandeira','culture',65,'See the coastal fort at the entrance to the harbour.'],
        ['Praça de Gil Eanes cafés','food',60,'Take a lunch or coffee break in the old town.','Praça Gil Eanes Lagos restaurants'],
      ]],
      ['Lagos coast', [
        ['Ponta da Piedade','outdoors',85,'See the golden cliffs from the coastal paths.'],
        ['Praia de Dona Ana','outdoors',80,'Spend part of the day at the sheltered beach.'],
        ['Praia do Camilo viewpoint','outdoors',60,'Enjoy coastal views. Check the stairs before heading down.','Praia do Camilo Lagos'],
        ['Porto de Mós beach','outdoors',90,'Leave time to walk the sandy shoreline.','Praia de Porto de Mós Lagos'],
        ['Porto de Mós beach cafés','food',70,'Break for lunch near the beach.','restaurants Praia de Porto de Mós Lagos'],
        ['Farol da Ponta da Piedade','culture',40,'See the lighthouse from the public paths.'],
        ['Praia do Pinhão','outdoors',55,'Consider a short beach stop if access suits your party.','Praia do Pinhão Lagos Portugal'],
      ]],
      ['Portimão & Praia da Rocha', [
        ['Museu de Portimão','culture',85,'Explore local fishing and industrial history in a former cannery.'],
        ['Portimão riverside','outdoors',60,'Walk the Arade promenade.','Zona Ribeirinha Portimão'],
        ['Mercado Municipal de Portimão','food',55,'Look for regional food at the market.'],
        ['Rua do Comércio','shopping',55,'Browse shops in central Portimão.','Rua do Comércio Portimão'],
        ['Praia da Rocha','outdoors',85,'Build in time at the broad sandy beach.'],
        ['Fortaleza de Santa Catarina','culture',45,'Walk to the fort viewpoint above the river mouth.','Fortaleza de Santa Catarina Portimão'],
        ['Praia da Rocha restaurants','food',75,'Allow time for a lunch stop near the water.','Praia da Rocha restaurants Portimão'],
      ]],
    ],
  },
};

for (const city of Object.values(cities)) {
  city.places = city.areas.flatMap(([area, entries], areaNumber) =>
    entries.map(([name,type,minutes,description,query], index) => ({
      id:areaNumber * 10 + index, name, type, minutes, area, description, query:query ?? name,
    })),
  );
}
