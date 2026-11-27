import { SAMPLE_NAME, SAMPLE_TEXT } from './sample';
import supportTicket1 from '../tests/fixtures/corpus/support-ticket-1.json';
import hrExport1 from '../tests/fixtures/corpus/hr-export-1.json';

export interface CorpusItem {
  name: string;
  kind: string;
  text: string;
  generatedBy: string;
}

export const ALL_SAMPLES: CorpusItem[] = [
  {
    name: SAMPLE_NAME,
    kind: 'support ticket',
    text: SAMPLE_TEXT,
    generatedBy: 'hand-written',
  },
  {
    name: 'support-ticket-1.txt',
    kind: supportTicket1.kind,
    text: supportTicket1.text,
    generatedBy: supportTicket1.generatedBy,
  },
  {
    name: 'hr-export-1.csv',
    kind: hrExport1.kind,
    text: hrExport1.text,
    generatedBy: hrExport1.generatedBy,
  },
];
