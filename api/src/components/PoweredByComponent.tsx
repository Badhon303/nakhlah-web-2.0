import Image from 'next/image'

export default function PoweredByComponent() {
  return (
    <div>
      Powered By
      <Image src="/assets/finTechHub-logo.png" alt="FinTechHub Logo" width={150} height={25} priority style={{ width: '150px', height: 'auto' }} />
    </div>
  )
}
