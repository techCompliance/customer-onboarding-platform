import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const dbUser = await prisma.user.findUnique({
    where: { authUserId: user.id },
    include: { organization: true }
  });

  if (!dbUser) {
    redirect('/login');
  }

  const customers = await prisma.customer.findMany({
    where: { organizationId: dbUser.organizationId },
    orderBy: { createdAt: 'desc' },
    take: 50
  });

  const stats = {
    total: await prisma.customer.count({ where: { organizationId: dbUser.organizationId } }),
    invited: await prisma.customer.count({ where: { organizationId: dbUser.organizationId, status: 'invited' } }),
    inProgress: await prisma.customer.count({ where: { organizationId: dbUser.organizationId, status: 'in_progress' } }),
    completed: await prisma.customer.count({ where: { organizationId: dbUser.organizationId, status: 'completed' } }),
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <h1 className="text-xl font-bold text-gray-900">{dbUser.organization.name}</h1>
            <div className="flex items-center gap-4">
              <span className="text-sm text-gray-700">{dbUser.name}</span>
              <form action="/api/auth/logout" method="POST">
                <button className="btn btn-secondary">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 fade-in">
          <h2 className="text-2xl font-semibold text-gray-900 mb-6">Your Progress</h2>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="stat-card">
              <div className="stat-label">Total Customers</div>
              <div className="stat-value text-gray-900">{stats.total}</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Invited</div>
              <div className="stat-value text-yellow-600">{stats.invited}</div>
              <div className="text-xs text-gray-500 mt-2">Waiting to start</div>
            </div>

            <div className="stat-card">
              <div className="stat-label">In Progress</div>
              <div className="stat-value text-blue-600">{stats.inProgress}</div>
              <div className="text-xs text-gray-500 mt-2">Actively onboarding</div>
            </div>

            <div className="stat-card success-pulse">
              <div className="stat-label">Completed</div>
              <div className="stat-value text-green-600">{stats.completed}</div>
              <div className="text-xs text-green-600 mt-2 font-medium">Fully onboarded</div>
            </div>
          </div>
        </div>

        <div className="card p-6 slide-up">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl font-medium text-gray-900">Customers</h3>
            <a href="/dashboard/invite" className="btn btn-primary">
              Invite Customer
            </a>
          </div>

          {customers.length === 0 ? (
            <div className="empty-state">
              <svg
                className="empty-state-icon"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
              <h3 className="empty-state-title">Ready to grow your business?</h3>
              <p className="empty-state-description">
                Start by inviting your first customer. They'll receive a personalized link to begin their onboarding journey, and you'll guide them every step of the way.
              </p>
              <div className="mt-6">
                <a href="/dashboard/invite" className="btn btn-primary">
                  Invite Your First Customer
                </a>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead>
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Email
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Progress
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Created
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {customers.map((customer) => (
                    <tr key={customer.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-gray-900">
                          {customer.firstName && customer.lastName
                            ? `${customer.firstName} ${customer.lastName}`
                            : customer.firstName || 'Not provided'}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm text-gray-500">{customer.email || 'Not provided'}</div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={
                          customer.status === 'completed' ? 'badge badge-completed' :
                          customer.status === 'in_progress' ? 'badge badge-progress' :
                          'badge badge-invited'
                        }>
                          {customer.status === 'in_progress' ? 'In Progress' :
                           customer.status === 'completed' ? 'Completed' : 'Invited'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div className="text-sm text-gray-900 mr-3">
                            Step {customer.onboardingStep} of 6
                          </div>
                          <div className="w-24 bg-gray-200 rounded-full h-2">
                            <div
                              className={`h-2 rounded-full transition-all duration-300 ${
                                customer.status === 'completed' ? 'bg-green-600' : 'bg-blue-600'
                              }`}
                              style={{ width: `${(customer.onboardingStep / 6) * 100}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {new Date(customer.createdAt).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                        <a
                          href={`/customers/${customer.id}`}
                          className="text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          View Details
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
