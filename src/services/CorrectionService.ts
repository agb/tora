/**
 * Abstract Correction Service Interface
 * Defines the contract for grammar/spelling correction service implementations
 */

import { CorrectionRequest, CorrectionResult } from '../core/types/CorrectionTypes';

/**
 * Abstract correction service interface
 */
export interface ICorrectionService {
  /**
   * Check text for grammar and spelling errors
   */
  check(request: CorrectionRequest): Promise<CorrectionResult>;

  /**
   * Check text and auto-apply corrections
   */
  correct(request: CorrectionRequest): Promise<CorrectionResult>;

  /**
   * Check if the service is available/configured
   */
  isAvailable(): boolean;

  /**
   * Get service name/identifier
   */
  getName(): string;

  /**
   * Clear correction cache
   */
  clearCache(): void;
}

