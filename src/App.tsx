import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

type Role = 'manager' | 'waiter' | 'cashier' | 'developer'
type DisplayTarget = 'bar' | 'kitchen'
type Screen = 'orders' | 'payments' | 'reports' | 'manager-settings' | 'developer-settings'
type SplitMode = 'full' | 'equal' | 'by-item'

type UserAccount = {
  id: string
  name: string
  passwordHash: string
  role: Role
  enabled: boolean
}

type LegacyUserAccount = UserAccount & {
  password?: string
}

type RestaurantSettings = {
  name: string
  currency: string
}

type FoodItem = {
  id: string
  name: string
  price: number
  discount: number
  categories: string[]
  enabled: boolean
  displayTarget: DisplayTarget
}

type InventoryItem = {
  id: string
  name: string
  beginningStock: number
  inStock: number
  outStock: number
}

type OrderLine = {
  itemId: string
  name: string
  price: number
  discount: number
  quantity: number
}

type PaymentRecord = {
  id: string
  orderId: string
  createdAt: string
  mode: SplitMode
  amountDue: number
  tip: number
  paidAmount: number
  change: number
  itemIds?: string[]
}

type Order = {
  id: string
  status: 'open' | 'completed'
  createdAt: string
  completedAt?: string
  lines: OrderLine[]
  remainingLines: OrderLine[]
  subtotal: number
  discountTotal: number
  total: number
  remainingTotal: number
  payments: PaymentRecord[]
  inventoryDeducted: boolean
}

type Subscription = {
  expiresAt: string
}

type RoleAccess = Record<Role, Screen[]>

const STORAGE_KEYS = {
  users: 'pos.users',
  restaurant: 'pos.restaurant',
  foodItems: 'pos.foodItems',
  inventory: 'pos.inventory',
  orders: 'pos.orders',
  subscription: 'pos.subscription',
} as const

const defaultUsersSeed: Array<Omit<UserAccount, 'passwordHash'> & { password: string }> = [
  { id: 'u-manager', name: 'manager', password: 'manager123', role: 'manager', enabled: true },
  { id: 'u-waiter', name: 'waiter', password: 'waiter123', role: 'waiter', enabled: true },
  { id: 'u-cashier', name: 'cashier', password: 'cashier123', role: 'cashier', enabled: true },
  { id: 'u-developer', name: 'developer', password: 'developer123', role: 'developer', enabled: true },
]

const roleAccess: RoleAccess = {
  manager: ['orders', 'payments', 'reports', 'manager-settings'],
  waiter: ['orders'],
  cashier: ['orders', 'payments', 'reports'],
  developer: ['developer-settings'],
}

const defaultRestaurant: RestaurantSettings = {
  name: 'POS Restaurant',
  currency: 'USD',
}

const defaultFoodItems: FoodItem[] = [
  {
    id: 'f-burger',
    name: 'Burger',
    price: 12,
    discount: 0,
    categories: ['Main Course'],
    enabled: true,
    displayTarget: 'kitchen',
  },
  {
    id: 'f-cola',
    name: 'Cola',
    price: 4,
    discount: 0,
    categories: ['Beverage'],
    enabled: true,
    displayTarget: 'bar',
  },
]

const defaultInventory: InventoryItem[] = [
  { id: 'i-burger', name: 'Burger', beginningStock: 30, inStock: 0, outStock: 0 },
  { id: 'i-cola', name: 'Cola', beginningStock: 80, inStock: 0, outStock: 0 },
]

const defaultSubscription = (): Subscription => ({
  expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365).toISOString().slice(0, 10),
})

const safeParse = <T,>(value: string | null, fallback: T): T => {
  if (!value) {
    return fallback
  }

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

const hashPassword = async (password: string): Promise<string> => {
  const encoded = new TextEncoder().encode(password)
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((value) => value.toString(16).padStart(2, '0')).join('')
}

const initializeUsers = async (storedUsersRaw: string | null): Promise<UserAccount[]> => {
  const storedUsers = safeParse<LegacyUserAccount[]>(storedUsersRaw, [])
  const sourceUsers = storedUsers.length > 0 ? storedUsers : defaultUsersSeed

  return Promise.all(
    sourceUsers.map(async (user) => {
      if ('passwordHash' in user && user.passwordHash) {
        return {
          id: user.id,
          name: user.name,
          passwordHash: user.passwordHash,
          role: user.role,
          enabled: user.enabled,
        }
      }

      return {
        id: user.id,
        name: user.name,
        passwordHash: await hashPassword(user.password ?? ''),
        role: user.role,
        enabled: user.enabled,
      }
    }),
  )
}

const roundCurrency = (value: number): number => Math.round(value * 100) / 100

const inventoryEndingStock = (item: InventoryItem): number =>
  roundCurrency(item.beginningStock + item.inStock - item.outStock)

const dateWithinRange = (date: string, period: 'daily' | 'weekly' | 'monthly'): boolean => {
  const target = new Date(date)
  const now = new Date()

  if (period === 'daily') {
    return target.toDateString() === now.toDateString()
  }

  const sevenDaysAgo = new Date(now)
  sevenDaysAgo.setDate(now.getDate() - 7)

  if (period === 'weekly') {
    return target >= sevenDaysAgo
  }

  const monthAgo = new Date(now)
  monthAgo.setMonth(now.getMonth() - 1)
  return target >= monthAgo
}

const hasRoleAccess = (role: Role, screen: Screen): boolean => roleAccess[role].includes(screen)

const currencyFormatter = (currency: string): Intl.NumberFormat =>
  new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  })

function App() {
  const [users, setUsers] = useState<UserAccount[]>([])
  const [usersReady, setUsersReady] = useState(false)
  const [restaurant, setRestaurant] = useState<RestaurantSettings>(() =>
    safeParse(localStorage.getItem(STORAGE_KEYS.restaurant), defaultRestaurant),
  )
  const [foodItems, setFoodItems] = useState<FoodItem[]>(() =>
    safeParse(localStorage.getItem(STORAGE_KEYS.foodItems), defaultFoodItems),
  )
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(() =>
    safeParse(localStorage.getItem(STORAGE_KEYS.inventory), defaultInventory),
  )
  const [orders, setOrders] = useState<Order[]>(() => safeParse(localStorage.getItem(STORAGE_KEYS.orders), []))
  const [subscription, setSubscription] = useState<Subscription>(() =>
    safeParse(localStorage.getItem(STORAGE_KEYS.subscription), defaultSubscription()),
  )

  const [activeUser, setActiveUser] = useState<UserAccount | null>(null)
  const [activeScreen, setActiveScreen] = useState<Screen>('orders')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [loginName, setLoginName] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  const [draftOrder, setDraftOrder] = useState<Record<string, number>>({})

  const [userForm, setUserForm] = useState<{
    name: string
    password: string
    role: Role
    enabled: boolean
  }>({
    name: '',
    password: '',
    role: 'waiter',
    enabled: true,
  })
  const [editingUserId, setEditingUserId] = useState('')

  const [foodSearch, setFoodSearch] = useState('')
  const [foodForm, setFoodForm] = useState<{
    name: string
    price: number
    discount: number
    categories: string
    enabled: boolean
    displayTarget: DisplayTarget
  }>({
    name: '',
    price: 0,
    discount: 0,
    categories: '',
    enabled: true,
    displayTarget: 'kitchen',
  })
  const [editingFoodId, setEditingFoodId] = useState('')

  const [inventorySearch, setInventorySearch] = useState('')
  const [inventoryForm, setInventoryForm] = useState<{
    name: string
    beginningStock: number
    inStock: number
    outStock: number
  }>({
    name: '',
    beginningStock: 0,
    inStock: 0,
    outStock: 0,
  })
  const [editingInventoryId, setEditingInventoryId] = useState('')

  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [splitMode, setSplitMode] = useState<SplitMode>('full')
  const [equalParts, setEqualParts] = useState(2)
  const [byItemSelection, setByItemSelection] = useState<{ itemId: string; quantity: number }>({
    itemId: '',
    quantity: 1,
  })
  const [tip, setTip] = useState(0)
  const [paidAmount, setPaidAmount] = useState(0)

  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily')

  const [subscriptionInput, setSubscriptionInput] = useState(subscription.expiresAt)

  useEffect(() => {
    const loadUsers = async () => {
      const loadedUsers = await initializeUsers(localStorage.getItem(STORAGE_KEYS.users))
      setUsers(loadedUsers)
      setUsersReady(true)
    }

    void loadUsers()
  }, [])

  useEffect(() => {
    if (!usersReady) {
      return
    }

    localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users))
  }, [users, usersReady])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.restaurant, JSON.stringify(restaurant))
  }, [restaurant])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.foodItems, JSON.stringify(foodItems))
  }, [foodItems])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.inventory, JSON.stringify(inventoryItems))
  }, [inventoryItems])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders))
  }, [orders])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.subscription, JSON.stringify(subscription))
  }, [subscription])

  const formatter = useMemo(() => currencyFormatter(restaurant.currency), [restaurant.currency])
  const subscriptionExpired = useMemo(() => new Date(subscription.expiresAt) < new Date(), [subscription.expiresAt])

  const openOrders = useMemo(() => orders.filter((order) => order.status === 'open'), [orders])
  const selectedOrder = useMemo(
    () => openOrders.find((order) => order.id === selectedOrderId) ?? null,
    [openOrders, selectedOrderId],
  )

  const filteredFoodItems = useMemo(
    () =>
      foodItems.filter((item) => item.name.toLowerCase().includes(foodSearch.toLowerCase().trim())),
    [foodItems, foodSearch],
  )
  const filteredInventory = useMemo(
    () =>
      inventoryItems.filter((item) => item.name.toLowerCase().includes(inventorySearch.toLowerCase().trim())),
    [inventoryItems, inventorySearch],
  )

  const paymentDue = useMemo(() => {
    if (!selectedOrder) {
      return 0
    }

    if (splitMode === 'full') {
      return selectedOrder.remainingTotal
    }

    if (splitMode === 'equal') {
      return roundCurrency(selectedOrder.remainingTotal / Math.max(1, equalParts))
    }

    const remainingLine = selectedOrder.remainingLines.find((line) => line.itemId === byItemSelection.itemId)
    if (!remainingLine) {
      return 0
    }

    const quantity = Math.min(byItemSelection.quantity, remainingLine.quantity)
    return roundCurrency(Math.max(0, remainingLine.price - remainingLine.discount) * quantity)
  }, [selectedOrder, splitMode, equalParts, byItemSelection])

  const totalPayable = useMemo(() => roundCurrency(paymentDue + Math.max(0, tip)), [paymentDue, tip])
  const changeAmount = useMemo(() => roundCurrency(Math.max(0, paidAmount - totalPayable)), [paidAmount, totalPayable])

  const reportOrders = useMemo(
    () => orders.filter((order) => order.status === 'completed' && order.completedAt && dateWithinRange(order.completedAt, reportPeriod)),
    [orders, reportPeriod],
  )
  const reportTransactions = useMemo(
    () =>
      orders
        .flatMap((order) => order.payments)
        .filter((payment) => dateWithinRange(payment.createdAt, reportPeriod)),
    [orders, reportPeriod],
  )

  const reportRevenue = useMemo(
    () => reportTransactions.reduce((sum, payment) => sum + payment.amountDue + payment.tip, 0),
    [reportTransactions],
  )

  const resetFormsMessage = () => {
    setError('')
    setMessage('')
  }

  const resetUserForm = () => {
    setUserForm({ name: '', password: '', role: 'waiter', enabled: true })
    setEditingUserId('')
  }

  const resetFoodForm = () => {
    setFoodForm({
      name: '',
      price: 0,
      discount: 0,
      categories: '',
      enabled: true,
      displayTarget: 'kitchen',
    })
    setEditingFoodId('')
  }

  const resetInventoryForm = () => {
    setInventoryForm({ name: '', beginningStock: 0, inStock: 0, outStock: 0 })
    setEditingInventoryId('')
  }

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!usersReady) {
      setError('Users are still loading. Please try again.')
      return
    }

    const inputHash = await hashPassword(loginPassword)
    const matchedUser = users.find((user) => user.name === loginName.trim() && user.passwordHash === inputHash)

    if (!matchedUser) {
      setError('Invalid credentials.')
      return
    }

    if (!matchedUser.enabled) {
      setError('Account is disabled. Contact a manager.')
      return
    }

    if (subscriptionExpired && matchedUser.role !== 'developer') {
      setError('Subscription expired. Only developer can access subscription settings.')
      return
    }

    setActiveUser(matchedUser)
    setActiveScreen(roleAccess[matchedUser.role][0])
    setMessage(`Logged in as ${matchedUser.role}.`)
  }

  const handleLogout = () => {
    setActiveUser(null)
    setSelectedOrderId('')
    setMessage('Logged out.')
    setError('')
  }

  const ensureManager = (): boolean => {
    if (activeUser?.role !== 'manager') {
      setError('Only manager can perform this action.')
      return false
    }

    return true
  }

  const ensureDeveloper = (): boolean => {
    if (activeUser?.role !== 'developer') {
      setError('Only developer can perform this action.')
      return false
    }

    return true
  }

  const handleAddOrUpdateUser = async (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!ensureManager()) {
      return
    }

    const name = userForm.name.trim()
    const password = userForm.password.trim()

    if (!name) {
      setError('Name is required.')
      return
    }

    const duplicate = users.find(
      (user) => user.name.toLowerCase() === name.toLowerCase() && user.id !== editingUserId,
    )
    if (duplicate) {
      setError('Login name already exists.')
      return
    }

    if (editingUserId) {
      const existingUser = users.find((user) => user.id === editingUserId)
      if (!existingUser) {
        setError('User not found.')
        return
      }

      const nextPasswordHash = password ? await hashPassword(password) : existingUser.passwordHash
      setUsers((previous) =>
        previous.map((user) =>
          user.id === editingUserId
            ? {
                ...user,
                name,
                role: userForm.role,
                enabled: userForm.enabled,
                passwordHash: nextPasswordHash,
              }
            : user,
        ),
      )
      setMessage('User updated.')
    } else {
      if (!password) {
        setError('Password is required for new users.')
        return
      }

      const passwordHash = await hashPassword(password)
      setUsers((previous) => [
        ...previous,
        {
          id: `u-${crypto.randomUUID()}`,
          name,
          passwordHash,
          role: userForm.role,
          enabled: userForm.enabled,
        },
      ])
      setMessage('User added.')
    }

    resetUserForm()
  }

  const handleDeleteUser = (id: string) => {
    if (!ensureManager()) {
      return
    }

    if (id === activeUser?.id) {
      setError('You cannot delete your own active account.')
      return
    }

    setUsers((previous) => previous.filter((user) => user.id !== id))
    setMessage('User deleted.')
  }

  const handleToggleUserEnabled = (id: string) => {
    if (!ensureManager()) {
      return
    }

    if (id === activeUser?.id) {
      setError('You cannot disable your own active account.')
      return
    }

    setUsers((previous) =>
      previous.map((user) => (user.id === id ? { ...user, enabled: !user.enabled } : user)),
    )
    setMessage('User status updated.')
  }

  const handleSaveRestaurant = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!ensureManager()) {
      return
    }

    if (!restaurant.name.trim() || !restaurant.currency.trim()) {
      setError('Restaurant name and currency are required.')
      return
    }

    setRestaurant((current) => ({
      ...current,
      name: restaurant.name.trim(),
      currency: restaurant.currency.trim().toUpperCase(),
    }))
    setMessage('Restaurant settings saved.')
  }

  const handleAddOrUpdateFood = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!ensureManager()) {
      return
    }

    const name = foodForm.name.trim()
    if (!name || foodForm.price < 0 || foodForm.discount < 0) {
      setError('Food item requires valid name, price, and discount values.')
      return
    }

    const payload: FoodItem = {
      id: editingFoodId || `f-${crypto.randomUUID()}`,
      name,
      price: roundCurrency(foodForm.price),
      discount: roundCurrency(foodForm.discount),
      categories: foodForm.categories
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
      enabled: foodForm.enabled,
      displayTarget: foodForm.displayTarget,
    }

    setFoodItems((previous) =>
      editingFoodId
        ? previous.map((item) => (item.id === editingFoodId ? payload : item))
        : [...previous, payload],
    )

    setMessage(editingFoodId ? 'Food item updated.' : 'Food item added.')
    resetFoodForm()
  }

  const handleDeleteFood = (id: string) => {
    if (!ensureManager()) {
      return
    }

    setFoodItems((previous) => previous.filter((item) => item.id !== id))
    setMessage('Food item deleted.')
  }

  const handleToggleFoodEnabled = (id: string) => {
    if (!ensureManager()) {
      return
    }

    setFoodItems((previous) =>
      previous.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)),
    )
    setMessage('Food item status updated.')
  }

  const handleAddOrUpdateInventory = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!ensureManager()) {
      return
    }

    const name = inventoryForm.name.trim()

    if (!name) {
      setError('Inventory name is required.')
      return
    }

    const payload: InventoryItem = {
      id: editingInventoryId || `i-${crypto.randomUUID()}`,
      name,
      beginningStock: Math.max(0, roundCurrency(inventoryForm.beginningStock)),
      inStock: Math.max(0, roundCurrency(inventoryForm.inStock)),
      outStock: Math.max(0, roundCurrency(inventoryForm.outStock)),
    }

    if (inventoryEndingStock(payload) < 0) {
      setError('Ending stock cannot be negative.')
      return
    }

    setInventoryItems((previous) =>
      editingInventoryId
        ? previous.map((item) => (item.id === editingInventoryId ? payload : item))
        : [...previous, payload],
    )

    setMessage(editingInventoryId ? 'Inventory item updated.' : 'Inventory item added.')
    resetInventoryForm()
  }

  const createOrder = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!activeUser || !hasRoleAccess(activeUser.role, 'orders')) {
      setError('You do not have permission to create orders.')
      return
    }

    const orderLines = foodItems
      .filter((item) => item.enabled)
      .map<OrderLine>((item) => ({
        itemId: item.id,
        name: item.name,
        price: item.price,
        discount: item.discount,
        quantity: Math.max(0, draftOrder[item.id] || 0),
      }))
      .filter((line) => line.quantity > 0)

    if (orderLines.length === 0) {
      setError('Select at least one item quantity before placing an order.')
      return
    }

    const subtotal = roundCurrency(orderLines.reduce((sum, line) => sum + line.price * line.quantity, 0))
    const discountTotal = roundCurrency(orderLines.reduce((sum, line) => sum + line.discount * line.quantity, 0))
    const total = roundCurrency(subtotal - discountTotal)

    const order: Order = {
      id: `o-${crypto.randomUUID()}`,
      status: 'open',
      createdAt: new Date().toISOString(),
      lines: orderLines,
      remainingLines: orderLines.map((line) => ({ ...line })),
      subtotal,
      discountTotal,
      total,
      remainingTotal: total,
      payments: [],
      inventoryDeducted: false,
    }

    setOrders((previous) => [order, ...previous])
    setDraftOrder({})
    setMessage('Order placed.')
  }

  const deductInventoryForOrder = (
    order: Order,
    inventorySnapshot: InventoryItem[],
  ): { ok: true; inventory: InventoryItem[] } | { ok: false; reason: string } => {
    const requiredByName = new Map<string, number>()

    for (const line of order.lines) {
      const key = line.name.trim().toLowerCase()
      requiredByName.set(key, (requiredByName.get(key) || 0) + line.quantity)
    }

    const nextInventory = inventorySnapshot.map((item) => ({ ...item }))

    for (const [nameKey, quantity] of requiredByName.entries()) {
      const inventoryItem = nextInventory.find((item) => item.name.trim().toLowerCase() === nameKey)
      if (!inventoryItem) {
        continue
      }

      const available = inventoryEndingStock(inventoryItem)
      if (available < quantity) {
        return { ok: false, reason: `Insufficient stock for ${inventoryItem.name}.` }
      }
    }

    for (const [nameKey, quantity] of requiredByName.entries()) {
      const inventoryItem = nextInventory.find((item) => item.name.trim().toLowerCase() === nameKey)
      if (!inventoryItem) {
        continue
      }

      inventoryItem.outStock = roundCurrency(inventoryItem.outStock + quantity)
    }

    return { ok: true, inventory: nextInventory }
  }

  const finalizePayment = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!activeUser || !hasRoleAccess(activeUser.role, 'payments')) {
      setError('You do not have permission to process payments.')
      return
    }

    if (!selectedOrder) {
      setError('Select an open order.')
      return
    }

    if (paymentDue <= 0) {
      setError('Payment amount must be greater than zero.')
      return
    }

    if (paymentDue > selectedOrder.remainingTotal) {
      setError('Payment cannot exceed remaining order balance.')
      return
    }

    if (paidAmount < totalPayable) {
      setError('Paid amount must cover total plus tip.')
      return
    }

    let adjustedRemainingLines = selectedOrder.remainingLines.map((line) => ({ ...line }))
    let processedItemIds: string[] | undefined

    if (splitMode === 'by-item') {
      const targetLine = adjustedRemainingLines.find((line) => line.itemId === byItemSelection.itemId)
      if (!targetLine) {
        setError('Select an item for item-based split billing.')
        return
      }

      const quantity = Math.min(byItemSelection.quantity, targetLine.quantity)
      if (quantity <= 0) {
        setError('Item split quantity must be greater than zero.')
        return
      }

      targetLine.quantity -= quantity
      adjustedRemainingLines = adjustedRemainingLines.filter((line) => line.quantity > 0)
      processedItemIds = [targetLine.itemId]
    }

    const payment: PaymentRecord = {
      id: `p-${crypto.randomUUID()}`,
      orderId: selectedOrder.id,
      createdAt: new Date().toISOString(),
      mode: splitMode,
      amountDue: roundCurrency(paymentDue),
      tip: roundCurrency(Math.max(0, tip)),
      paidAmount: roundCurrency(paidAmount),
      change: roundCurrency(changeAmount),
      itemIds: processedItemIds,
    }

    const nextRemainingTotal = roundCurrency(Math.max(0, selectedOrder.remainingTotal - paymentDue))
    const completed = nextRemainingTotal === 0

    const nextOrder: Order = {
      ...selectedOrder,
      remainingLines: completed
        ? selectedOrder.remainingLines.map((line) => ({ ...line, quantity: 0 })).filter((line) => line.quantity > 0)
        : adjustedRemainingLines,
      remainingTotal: nextRemainingTotal,
      payments: [...selectedOrder.payments, payment],
      status: completed ? 'completed' : 'open',
      completedAt: completed ? new Date().toISOString() : selectedOrder.completedAt,
    }

    let nextInventory = inventoryItems

    if (completed && !selectedOrder.inventoryDeducted) {
      const deductionResult = deductInventoryForOrder(nextOrder, inventoryItems)

      if (!deductionResult.ok) {
        setError(deductionResult.reason)
        return
      }

      nextInventory = deductionResult.inventory
      nextOrder.inventoryDeducted = true
    }

    setInventoryItems(nextInventory)

    setOrders((previous) => previous.map((order) => (order.id === nextOrder.id ? nextOrder : order)))

    setPaidAmount(0)
    setTip(0)
    setByItemSelection({ itemId: '', quantity: 1 })
    setSplitMode('full')

    if (nextOrder.status === 'completed') {
      setSelectedOrderId('')
      setMessage('Payment complete. Order closed and inventory deducted.')
    } else {
      setMessage('Partial split payment captured.')
    }
  }

  const printReceipt = (order: Order) => {
    const tipTotal = order.payments.reduce((sum, payment) => sum + payment.tip, 0)
    const paidTotal = order.payments.reduce((sum, payment) => sum + payment.paidAmount, 0)
    const changeTotal = order.payments.reduce((sum, payment) => sum + payment.change, 0)

    const lines = order.lines
      .map(
        (line) =>
          `${line.name} x${line.quantity} @ ${formatter.format(line.price)}${line.discount > 0 ? ` (-${formatter.format(line.discount)} discount)` : ''}`,
      )
      .join('\n')

    const receipt = [
      restaurant.name,
      `Order: ${order.id}`,
      `Date: ${new Date(order.completedAt ?? order.createdAt).toLocaleString()}`,
      '',
      lines,
      '',
      `Subtotal: ${formatter.format(order.subtotal)}`,
      `Discounts: ${formatter.format(order.discountTotal)}`,
      `Total: ${formatter.format(order.total)}`,
      `Tip: ${formatter.format(tipTotal)}`,
      `Paid: ${formatter.format(paidTotal)}`,
      `Change: ${formatter.format(changeTotal)}`,
    ].join('\n')

    const receiptWindow = window.open('', '_blank', 'width=420,height=640')

    if (!receiptWindow) {
      setError('Unable to open print window. Allow pop-ups and try again.')
      return
    }

    receiptWindow.document.write('<!doctype html><html><body></body></html>')
    const pre = receiptWindow.document.createElement('pre')
    pre.textContent = receipt
    receiptWindow.document.body.append(pre)
    receiptWindow.document.close()
    receiptWindow.focus()
    receiptWindow.print()
  }

  const saveSubscription = (event: FormEvent) => {
    event.preventDefault()
    resetFormsMessage()

    if (!ensureDeveloper()) {
      return
    }

    if (!subscriptionInput) {
      setError('Subscription expiration date is required.')
      return
    }

    setSubscription({ expiresAt: subscriptionInput })
    setMessage('Subscription updated.')
  }

  if (!activeUser) {
    return (
      <main className="app-shell">
        <section className="panel">
          <h1>POS v2.0 Login</h1>
          <p className="subtitle">Login as manager, waiter, cashier, or developer.</p>
          <form className="stack" onSubmit={handleLogin}>
            <label>
              Name
              <input value={loginName} onChange={(event) => setLoginName(event.target.value)} required />
            </label>
            <label>
              Password
              <input
                type="password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={!usersReady}>
              {usersReady ? 'Login' : 'Loading users...'}
            </button>
          </form>

          {subscriptionExpired && <p className="error">Subscription expired: only developer login is allowed until renewed.</p>}
          {error && <p className="error">{error}</p>}
        </section>
      </main>
    )
  }

  const visibleScreens = roleAccess[activeUser.role]
  const resolvedActiveScreen = visibleScreens.includes(activeScreen) ? activeScreen : visibleScreens[0]
  const completedOrders = orders.filter((order) => order.status === 'completed')

  return (
    <main className="app-shell">
      <section className="panel">
        <div className="row">
          <div>
            <h1>{restaurant.name}</h1>
            <p className="subtitle">Role: {activeUser.role}</p>
            {subscriptionExpired && activeUser.role === 'developer' && (
              <p className="warning">Subscription expired. Renew in Developer Settings.</p>
            )}
          </div>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </section>

      <section className="panel nav-panel">
        {visibleScreens.map((screen) => (
          <button
            key={screen}
            className={resolvedActiveScreen === screen ? 'active' : ''}
            onClick={() => {
              setActiveScreen(screen)
              setError('')
              setMessage('')
            }}
          >
            {screen}
          </button>
        ))}
      </section>

      {message && <p className="message">{message}</p>}
      {error && <p className="error">{error}</p>}

      {resolvedActiveScreen === 'orders' && (
        <section className="panel stack">
          <h2>Order entry</h2>
          <form onSubmit={createOrder} className="stack">
            <div className="grid two">
              {foodItems
                .filter((item) => item.enabled)
                .map((item) => (
                  <label key={item.id}>
                    {item.name} ({formatter.format(item.price)} / discount {formatter.format(item.discount)})
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={draftOrder[item.id] ?? 0}
                      onChange={(event) =>
                        setDraftOrder((previous) => ({
                          ...previous,
                          [item.id]: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                ))}
            </div>
            <button type="submit">Place order</button>
          </form>

          <h3>Open orders</h3>
          {openOrders.length === 0 ? (
            <p>No open orders.</p>
          ) : (
            <ul className="list">
              {openOrders.map((order) => (
                <li key={order.id}>
                  <strong>{order.id}</strong> — remaining {formatter.format(order.remainingTotal)}
                </li>
              ))}
            </ul>
          )}

          <h3>Completed orders</h3>
          {completedOrders.length === 0 ? (
            <p>No completed orders yet.</p>
          ) : (
            <ul className="list">
              {completedOrders.map((order) => (
                <li key={order.id} className="row">
                  <span>
                    {order.id} — total {formatter.format(order.total)}
                  </span>
                  <button onClick={() => printReceipt(order)}>Print receipt</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {resolvedActiveScreen === 'payments' && (
        <section className="panel stack">
          <h2>Payments</h2>
          <label>
            Open order
            <select
              value={selectedOrderId}
              onChange={(event) => {
                setSelectedOrderId(event.target.value)
                setPaidAmount(0)
                setTip(0)
                setByItemSelection({ itemId: '', quantity: 1 })
              }}
            >
              <option value="">Select order</option>
              {openOrders.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.id} - {formatter.format(order.remainingTotal)}
                </option>
              ))}
            </select>
          </label>

          {selectedOrder && (
            <form onSubmit={finalizePayment} className="stack">
              <p>
                Remaining total: <strong>{formatter.format(selectedOrder.remainingTotal)}</strong>
              </p>

              <div className="row wrap">
                <label>
                  <input
                    type="radio"
                    checked={splitMode === 'full'}
                    onChange={() => setSplitMode('full')}
                  />
                  Full payment
                </label>
                <label>
                  <input
                    type="radio"
                    checked={splitMode === 'equal'}
                    onChange={() => setSplitMode('equal')}
                  />
                  Equal split
                </label>
                <label>
                  <input
                    type="radio"
                    checked={splitMode === 'by-item'}
                    onChange={() => setSplitMode('by-item')}
                  />
                  Split by item
                </label>
              </div>

              {splitMode === 'equal' && (
                <label>
                  Number of equal parts
                  <input
                    type="number"
                    min={2}
                    value={equalParts}
                    onChange={(event) => setEqualParts(Number(event.target.value) || 2)}
                  />
                </label>
              )}

              {splitMode === 'by-item' && (
                <div className="grid two">
                  <label>
                    Item
                    <select
                      value={byItemSelection.itemId}
                      onChange={(event) =>
                        setByItemSelection((previous) => ({ ...previous, itemId: event.target.value }))
                      }
                    >
                      <option value="">Select item</option>
                      {selectedOrder.remainingLines.map((line) => (
                        <option key={line.itemId} value={line.itemId}>
                          {line.name} ({line.quantity} left)
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Quantity
                    <input
                      type="number"
                      min={1}
                      value={byItemSelection.quantity}
                      onChange={(event) =>
                        setByItemSelection((previous) => ({
                          ...previous,
                          quantity: Number(event.target.value) || 1,
                        }))
                      }
                    />
                  </label>
                </div>
              )}

              <label>
                Tip
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={tip}
                  onChange={(event) => setTip(Number(event.target.value) || 0)}
                />
              </label>

              <label>
                Paid amount
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={paidAmount}
                  onChange={(event) => setPaidAmount(Number(event.target.value) || 0)}
                />
              </label>

              <p>
                Due: <strong>{formatter.format(paymentDue)}</strong>
              </p>
              <p>
                Due + tip: <strong>{formatter.format(totalPayable)}</strong>
              </p>
              <p>
                Change: <strong>{formatter.format(changeAmount)}</strong>
              </p>

              <button type="submit">Finalize payment</button>
            </form>
          )}
        </section>
      )}

      {resolvedActiveScreen === 'reports' && (
        <section className="panel stack">
          <h2>Sales reports</h2>

          <label>
            Report period
            <select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value as 'daily' | 'weekly' | 'monthly')}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>

          <div className="grid three">
            <article className="sub-panel">
              <h3>Revenue</h3>
              <p>{formatter.format(reportRevenue)}</p>
            </article>
            <article className="sub-panel">
              <h3>Orders</h3>
              <p>{reportOrders.length}</p>
            </article>
            <article className="sub-panel">
              <h3>Payments</h3>
              <p>{reportTransactions.length}</p>
            </article>
          </div>

          <ul className="list">
            {reportTransactions.map((payment) => (
              <li key={payment.id}>
                {new Date(payment.createdAt).toLocaleString()} - {payment.orderId} - revenue{' '}
                {formatter.format(payment.amountDue + payment.tip)} (tip {formatter.format(payment.tip)}, paid{' '}
                {formatter.format(payment.paidAmount)}, change {formatter.format(payment.change)})
              </li>
            ))}
          </ul>
        </section>
      )}

      {resolvedActiveScreen === 'manager-settings' && (
        <section className="panel stack">
          <h2>Manager settings</h2>

          <article className="sub-panel stack">
            <h3>Login management</h3>
            <form onSubmit={handleAddOrUpdateUser} className="grid four">
              <label>
                Name
                <input
                  value={userForm.name}
                  onChange={(event) => setUserForm((previous) => ({ ...previous, name: event.target.value }))}
                  required
                />
              </label>
              <label>
                Password {editingUserId ? '(optional to keep current)' : ''}
                <input
                  type="password"
                  value={userForm.password}
                  onChange={(event) =>
                    setUserForm((previous) => ({ ...previous, password: event.target.value }))
                  }
                  required={!editingUserId}
                />
              </label>
              <label>
                Role
                <select
                  value={userForm.role}
                  onChange={(event) =>
                    setUserForm((previous) => ({
                      ...previous,
                      role: event.target.value as Role,
                    }))
                  }
                >
                  <option value="manager">manager</option>
                  <option value="waiter">waiter</option>
                  <option value="cashier">cashier</option>
                  <option value="developer">developer</option>
                </select>
              </label>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={userForm.enabled}
                  onChange={(event) =>
                    setUserForm((previous) => ({ ...previous, enabled: event.target.checked }))
                  }
                />
                Enabled
              </label>

              <div className="row wrap">
                <button type="submit">{editingUserId ? 'Update user' : 'Add user'}</button>
                {editingUserId && (
                  <button type="button" onClick={resetUserForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <ul className="list">
              {users.map((user) => (
                <li key={user.id} className="row wrap">
                  <span>
                    {user.name} ({user.role}) - {user.enabled ? 'enabled' : 'disabled'}
                  </span>
                  <div className="row wrap">
                    <button
                      onClick={() => {
                        setEditingUserId(user.id)
                        setUserForm({
                          name: user.name,
                          password: '',
                          role: user.role,
                          enabled: user.enabled,
                        })
                      }}
                    >
                      Edit
                    </button>
                    <button onClick={() => handleToggleUserEnabled(user.id)}>
                      {user.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button onClick={() => handleDeleteUser(user.id)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          </article>

          <article className="sub-panel stack">
            <h3>Restaurant configuration</h3>
            <form onSubmit={handleSaveRestaurant} className="grid two">
              <label>
                Restaurant name
                <input
                  value={restaurant.name}
                  onChange={(event) =>
                    setRestaurant((previous) => ({ ...previous, name: event.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Currency (ISO code)
                <input
                  value={restaurant.currency}
                  onChange={(event) =>
                    setRestaurant((previous) => ({ ...previous, currency: event.target.value }))
                  }
                  required
                />
              </label>
              <button type="submit">Save restaurant settings</button>
            </form>
          </article>

          <article className="sub-panel stack">
            <h3>Food item management</h3>
            <label>
              Search items
              <input value={foodSearch} onChange={(event) => setFoodSearch(event.target.value)} />
            </label>

            <form onSubmit={handleAddOrUpdateFood} className="grid four">
              <label>
                Name
                <input
                  value={foodForm.name}
                  onChange={(event) => setFoodForm((previous) => ({ ...previous, name: event.target.value }))}
                  required
                />
              </label>
              <label>
                Price
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={foodForm.price}
                  onChange={(event) =>
                    setFoodForm((previous) => ({ ...previous, price: Number(event.target.value) || 0 }))
                  }
                  required
                />
              </label>
              <label>
                Discount
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={foodForm.discount}
                  onChange={(event) =>
                    setFoodForm((previous) => ({ ...previous, discount: Number(event.target.value) || 0 }))
                  }
                />
              </label>
              <label>
                Categories (comma separated)
                <input
                  value={foodForm.categories}
                  onChange={(event) =>
                    setFoodForm((previous) => ({ ...previous, categories: event.target.value }))
                  }
                />
              </label>
              <label>
                Display target
                <select
                  value={foodForm.displayTarget}
                  onChange={(event) =>
                    setFoodForm((previous) => ({
                      ...previous,
                      displayTarget: event.target.value as DisplayTarget,
                    }))
                  }
                >
                  <option value="bar">bar</option>
                  <option value="kitchen">kitchen</option>
                </select>
              </label>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={foodForm.enabled}
                  onChange={(event) =>
                    setFoodForm((previous) => ({ ...previous, enabled: event.target.checked }))
                  }
                />
                Enabled
              </label>
              <div className="row wrap">
                <button type="submit">{editingFoodId ? 'Update item' : 'Add item'}</button>
                {editingFoodId && (
                  <button type="button" onClick={resetFoodForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <ul className="list">
              {filteredFoodItems.map((item) => (
                <li key={item.id} className="row wrap">
                  <span>
                    {item.name} / {formatter.format(item.price)} / discount {formatter.format(item.discount)} /{' '}
                    {item.categories.join(', ') || 'uncategorized'} / {item.displayTarget} /{' '}
                    {item.enabled ? 'enabled' : 'disabled'}
                  </span>
                  <div className="row wrap">
                    <button
                      onClick={() => {
                        setEditingFoodId(item.id)
                        setFoodForm({
                          name: item.name,
                          price: item.price,
                          discount: item.discount,
                          categories: item.categories.join(', '),
                          enabled: item.enabled,
                          displayTarget: item.displayTarget,
                        })
                      }}
                    >
                      Edit
                    </button>
                    <button onClick={() => handleToggleFoodEnabled(item.id)}>
                      {item.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button onClick={() => handleDeleteFood(item.id)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          </article>

          <article className="sub-panel stack">
            <h3>Inventory management</h3>
            <label>
              Search inventory
              <input
                value={inventorySearch}
                onChange={(event) => setInventorySearch(event.target.value)}
              />
            </label>

            <form onSubmit={handleAddOrUpdateInventory} className="grid four">
              <label>
                Name
                <input
                  value={inventoryForm.name}
                  onChange={(event) =>
                    setInventoryForm((previous) => ({ ...previous, name: event.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Beginning stock
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={inventoryForm.beginningStock}
                  onChange={(event) =>
                    setInventoryForm((previous) => ({
                      ...previous,
                      beginningStock: Number(event.target.value) || 0,
                    }))
                  }
                />
              </label>
              <label>
                In / replenish
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={inventoryForm.inStock}
                  onChange={(event) =>
                    setInventoryForm((previous) => ({ ...previous, inStock: Number(event.target.value) || 0 }))
                  }
                />
              </label>
              <label>
                Out / used
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={inventoryForm.outStock}
                  onChange={(event) =>
                    setInventoryForm((previous) => ({ ...previous, outStock: Number(event.target.value) || 0 }))
                  }
                />
              </label>
              <div className="row wrap">
                <button type="submit">{editingInventoryId ? 'Update inventory' : 'Add inventory item'}</button>
                {editingInventoryId && (
                  <button type="button" onClick={resetInventoryForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <ul className="list">
              {filteredInventory.map((item) => (
                <li key={item.id} className="row wrap">
                  <span>
                    {item.name} — beginning {item.beginningStock}, in {item.inStock}, out {item.outStock}, ending{' '}
                    {inventoryEndingStock(item)}
                  </span>
                  <button
                    onClick={() => {
                      setEditingInventoryId(item.id)
                      setInventoryForm({
                        name: item.name,
                        beginningStock: item.beginningStock,
                        inStock: item.inStock,
                        outStock: item.outStock,
                      })
                    }}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </article>
        </section>
      )}

      {resolvedActiveScreen === 'developer-settings' && (
        <section className="panel stack">
          <h2>Developer settings</h2>
          <p>Subscription status: {subscriptionExpired ? 'Expired' : 'Active'}</p>
          <p>Expiration date: {subscription.expiresAt}</p>

          <form onSubmit={saveSubscription} className="stack">
            <label>
              Set subscription expiration date
              <input
                type="date"
                value={subscriptionInput}
                onChange={(event) => setSubscriptionInput(event.target.value)}
                required
              />
            </label>
            <button type="submit">Save subscription</button>
          </form>
        </section>
      )}
    </main>
  )
}

export default App
