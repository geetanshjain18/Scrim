import { analyze, AnalysisResult, Candidate } from './detect';

export interface WorkerRequest {
  id: number;
  text: string;
  additionalCandidates?: Candidate[];
}

export interface WorkerResponse {
  id: number;
  analysis: AnalysisResult;
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, text, additionalCandidates } = e.data;
  const analysis = analyze(text, additionalCandidates || []);
  const response: WorkerResponse = { id, analysis };
  self.postMessage(response);
};
