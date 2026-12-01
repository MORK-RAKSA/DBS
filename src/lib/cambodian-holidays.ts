export interface CambodianHoliday {
  startDate: string;
  endDate: string;
  titleKm: string;
  titleEn: string;
}

type HolidayDates = [start: string, end?: string];

const sharedDates = {
  newYear: ['01-01'],
  victory: ['01-07'],
  women: ['03-08'],
  khmerNewYear: ['04-14', '04-16'],
  labour: ['05-01'],
  kingBirthday: ['05-14'],
  queenMother: ['06-18'],
  constitution: ['09-24'],
  kingFather: ['10-15'],
  coronation: ['10-29'],
  independence: ['11-09'],
  peace: ['12-29'],
} satisfies Record<string, HolidayDates>;

const names = {
  newYear: ['ទិវាចូលឆ្នាំសកល', 'International New Year'],
  victory: ['ទិវាជ័យជម្នះ ៧ មករា', 'Victory over Genocide Day'],
  women: ['ទិវានារីអន្តរជាតិ', 'International Women’s Day'],
  khmerNewYear: ['បុណ្យចូលឆ្នាំថ្មីប្រពៃណីខ្មែរ', 'Khmer New Year'],
  labour: ['ទិវាពលកម្មអន្តរជាតិ', 'International Labour Day'],
  visak: ['ពិធីបុណ្យវិសាខបូជា', 'Visak Bochea'],
  ploughing: ['ព្រះរាជពិធីច្រត់ព្រះនង្គ័ល', 'Royal Ploughing Ceremony'],
  kingBirthday: ['ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្មព្រះមហាក្សត្រ', 'King’s Birthday'],
  queenMother: ['ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្មព្រះវររាជមាតា', 'Queen Mother’s Birthday'],
  constitution: ['ទិវាប្រកាសរដ្ឋធម្មនុញ្ញ', 'Constitution Day'],
  pchumBen: ['ពិធីបុណ្យភ្ជុំបិណ្ឌ', 'Pchum Ben'],
  kingFather: ['ទិវាប្រារព្ធព្រះវិញ្ញាណក្ខន្ធព្រះបរមរតនកោដ្ឋ', 'King Father’s Commemoration Day'],
  coronation: ['ព្រះរាជពិធីគ្រងព្រះបរមរាជសម្បត្តិ', 'King’s Coronation Day'],
  independence: ['ទិវាបុណ្យឯករាជ្យជាតិ', 'Independence Day'],
  water: ['ព្រះរាជពិធីបុណ្យអុំទូក', 'Water Festival'],
  peace: ['ទិវាសន្តិភាពនៅកម្ពុជា', 'Cambodia Peace Day'],
} as const;

type HolidayName = keyof typeof names;

// Royal Government sub-decrees 167 (2026) and 198 (2027).
const annualDates: Record<string, Record<HolidayName, HolidayDates>> = {
  '2026': {
    ...sharedDates,
    visak: ['05-01'],
    ploughing: ['05-05'],
    pchumBen: ['10-10', '10-12'],
    water: ['11-23', '11-25'],
  },
  '2027': {
    ...sharedDates,
    visak: ['05-20'],
    ploughing: ['05-24'],
    pchumBen: ['09-29', '10-01'],
    water: ['11-12', '11-14'],
  },
};

export const cambodianHolidays: readonly CambodianHoliday[] = Object.entries(annualDates)
  .flatMap(([year, holidays]) =>
    (Object.keys(holidays) as HolidayName[]).map((name) => {
      const [start, end = start] = holidays[name];
      const [titleKm, titleEn] = names[name];
      return { startDate: `${year}-${start}`, endDate: `${year}-${end}`, titleKm, titleEn };
    }),
  )
  .sort((a, b) => a.startDate.localeCompare(b.startDate));

export function cambodianHolidaysOn(date: string): CambodianHoliday[] {
  return cambodianHolidays.filter((holiday) => holiday.startDate <= date && date <= holiday.endDate);
}
