import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../../src/server.js';
import { prisma } from '../../src/db/prisma.js';

// Mock token for testing (in real scenario, would be a valid JWT)
const getMockToken = async (userId: string) => {
  // For now, return a placeholder; real tests would use a JWT library
  return 'mock-token-' + userId;
};

describe('Lead API Integration', () => {
  let schoolId: string;
  let token: string;

  beforeEach(async () => {
    // Create test school and user
    const pub = await prisma.publication.findFirst();
    const school = await prisma.school.create({
      data: {
        name: 'Test School',
        code: 'lead-test-' + Date.now(),
        slug: 'lead-test-' + Date.now(),
        publicationId: pub!.id,
      },
    });
    schoolId = school.id;

    const user = await prisma.user.create({
      data: {
        schoolId,
        role: 'SCHOOL_ADMIN',
        email: 'admin-lead-' + Date.now() + '@test.com',
        passwordHash: 'hashed',
        status: 'ACTIVE',
      },
    });

    token = await getMockToken(user.id);
  });

  it('POST /leads creates lead without auth (public)', async () => {
    const res = await request(app)
      .post('/api/v1/leads')
      .query({ schoolId })
      .send({
        parentName: 'John Doe',
        parentPhone: '9876543210',
        parentEmail: 'john@example.com',
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('9876543210');
    expect(res.body.leadId).toBeDefined();
  });

  it('POST /leads rejects invalid phone', async () => {
    const res = await request(app)
      .post('/api/v1/leads')
      .query({ schoolId })
      .send({
        parentName: 'John',
        parentPhone: 'invalid',
        parentEmail: null,
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      });

    expect(res.status).toBe(400);
  });

  it('POST /leads missing schoolId returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/leads')
      .send({
        parentName: 'John',
        parentPhone: '9876543210',
        parentEmail: null,
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      });

    expect(res.status).toBe(400);
  });

  it('POST /leads duplicate phone returns 409', async () => {
    // Create first lead
    const res1 = await request(app)
      .post('/api/v1/leads')
      .query({ schoolId })
      .send({
        parentName: 'A',
        parentPhone: '1111111111',
        parentEmail: null,
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      });

    expect(res1.status).toBe(201);

    // Try to create with same phone
    const res2 = await request(app)
      .post('/api/v1/leads')
      .query({ schoolId })
      .send({
        parentName: 'B',
        parentPhone: '1111111111',
        parentEmail: null,
        childName: null,
        classLevelInterest: null,
        childAgeMonths: null,
      });

    expect(res2.status).toBe(409);
  });
});
