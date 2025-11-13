import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { getEventStore } from '@/lib/events/event-store';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2),
  organizationName: z.string().min(2),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password, name, organizationName } = registerSchema.parse(body);

    const supabase = await createClient();
    
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name }
      }
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }

    if (!authData.user) {
      return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
    }

    const slug = organizationName.toLowerCase().replace(/[^a-z0-9]/g, '-');
    
    const org = await prisma.organization.create({
      data: {
        name: organizationName,
        slug,
      }
    });

    const user = await prisma.user.create({
      data: {
        email,
        name,
        organizationId: org.id,
        authUserId: authData.user.id,
        role: 'admin',
      }
    });

    const eventStore = getEventStore();
    await eventStore.append({
      type: 'user.invited',
      aggregateId: user.id,
      aggregateType: 'user',
      userId: user.id,
      payload: {
        organizationId: org.id,
        email,
        role: 'admin',
        invitedBy: user.id,
      }
    });

    await eventStore.append({
      type: 'organization.created',
      aggregateId: org.id,
      aggregateType: 'organization',
      userId: user.id,
      payload: {
        name: organizationName,
        slug,
        plan: 'free',
      }
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        organizationId: org.id,
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
