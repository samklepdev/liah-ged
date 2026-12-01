import { request } from '../lib/apiClient';

export type SubjectProgress = { slug: string; title: string; passed: boolean };

export type CertificateStatus =
  | {
      status: 'locked';
      subjects: SubjectProgress[];
      remainingCourses: number;
      totalCourses: number;
      eligible: boolean;
    }
  | {
      status: 'issued';
      certificate: { id: string; verificationId: string; issuedAt: string };
    };

export const certificatesApi = {
  getMine: () => request<CertificateStatus>('/certificates/me'),
  claim: () => request<CertificateStatus>('/certificates/claim', { method: 'POST' }),
  downloadUrl: (certificateId: string) => `/api/v1/certificates/${certificateId}/download`,
};
