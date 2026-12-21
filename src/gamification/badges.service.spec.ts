import { BadgesService } from './badges.service';

describe('BadgesService idempotent awarding', () => {
  let service: BadgesService;
  let badgeAwardRepository: {
    findOne: jest.Mock;
    insert: jest.Mock;
    save: jest.Mock;
  };

  beforeEach(() => {
    badgeAwardRepository = {
      findOne: jest.fn(),
      insert: jest.fn(),
      save: jest.fn(),
    };

    service = new BadgesService(badgeAwardRepository as any);
  });

  it('awards a badge when the user does not have it yet', async () => {
    badgeAwardRepository.findOne.mockResolvedValue(null);
    badgeAwardRepository.insert.mockResolvedValue({ identifiers: [{ id: 1 }] });

    const result = await service.awardBadge('user-1', 'badge-1');

    expect(badgeAwardRepository.findOne).toHaveBeenCalledWith({
      where: { userId: 'user-1', badgeId: 'badge-1' },
    });
    expect(badgeAwardRepository.insert).toHaveBeenCalledWith({
      userId: 'user-1',
      badgeId: 'badge-1',
    });
    expect(result).toEqual({ awarded: true, duplicate: false });
  });

  it('does not create a duplicate when the badge is awarded twice', async () => {
    badgeAwardRepository.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 1, userId: 'user-1', badgeId: 'badge-1' });
    badgeAwardRepository.insert.mockResolvedValue({ identifiers: [{ id: 1 }] });

    const first = await service.awardBadge('user-1', 'badge-1');
    const second = await service.awardBadge('user-1', 'badge-1');

    expect(first).toEqual({ awarded: true, duplicate: false });
    expect(second).toEqual({ awarded: false, duplicate: true });
    expect(badgeAwardRepository.insert).toHaveBeenCalledTimes(1);
  });

  it('treats a unique constraint violation as an idempotent duplicate on retry', async () => {
    badgeAwardRepository.findOne.mockResolvedValue(null);
    const uniqueViolation = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    badgeAwardRepository.insert.mockRejectedValue(uniqueViolation);

    const result = await service.awardBadge('user-1', 'badge-1');

    expect(result).toEqual({ awarded: false, duplicate: true });
    expect(badgeAwardRepository.insert).toHaveBeenCalledTimes(1);
  });

  it('rethrows unexpected errors from the repository', async () => {
    badgeAwardRepository.findOne.mockResolvedValue(null);
    badgeAwardRepository.insert.mockRejectedValue(new Error('connection lost'));

    await expect(service.awardBadge('user-1', 'badge-1')).rejects.toThrow('connection lost');
  });
});
