import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BadgeAward } from './badge-award.entity';

export interface AwardBadgeInput {
  userId: string;
  badgeId: string;
  awardedAt?: Date;
}

@Injectable()
export class BadgesService {
  constructor(
    @InjectRepository(BadgeAward)
    private readonly badgeAwards: Repository<BadgeAward>,
  ) {}

  /**
   * Award a badge to a user idempotently.
   *
   * A unique constraint on (userId, badgeId) guarantees no duplicates at the
   * database level. If the award already exists (or a concurrent insert wins
   * the race), we return the existing award instead of throwing, so event
   * handlers can safely retry.
   */
  async awardBadge(input: AwardBadgeInput): Promise<BadgeAward> {
    const { userId, badgeId, awardedAt } = input;

    const existing = await this.badgeAwards.findOne({
      where: { userId, badgeId },
    });
    if (existing) {
      return existing;
    }

    try {
      const award = this.badgeAwards.create({
        userId,
        badgeId,
        awardedAt: awardedAt ?? new Date(),
      });
      return await this.badgeAwards.save(award);
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const existingAfterRace = await this.badgeAwards.findOne({
          where: { userId, badgeId },
        });
        if (existingAfterRace) {
          return existingAfterRace;
        }
      }
      throw error;
    }
  }

  /**
   * Event-handler entry point. Safe to retry: duplicate awards are treated as
   * a no-op and never surface as errors.
   */
  async handleBadgeAwardEvent(input: AwardBadgeInput): Promise<BadgeAward> {
    return this.awardBadge(input);
  }

  private isUniqueViolation(error: unknown): boolean {
    const code = (error as { code?: string; driverError?: { code?: string } })
      ?.code ?? (error as { driverError?: { code?: string } })?.driverError?.code;
    // Postgres unique_violation = 23505, MySQL = ER_DUP_ENTRY, SQLite = SQLITE_CONSTRAINT
    return (
      code === '23505' ||
      code === 'ER_DUP_ENTRY' ||
      code === 'SQLITE_CONSTRAINT' ||
      code === 'SQLITE_CONSTRAINT_UNIQUE'
    );
  }
}
